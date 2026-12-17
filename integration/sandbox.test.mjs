import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { sandboxCLI, checkSnapshot } from './sandbox.mjs'

const pin = createHash('sha256').update('sample').digest('hex')
const stdout = pin + '  /sandbox/snapshot\n'
test('one pinned workload, explicit per-job target, no shell', async () => {
  for (const [runtime, prefix] of Object.entries({
    openshell: 'openshell sandbox exec --name demo --timeout 10 --no-tty --no-login-shell --',
    docker: 'docker exec demo', podman: 'podman exec demo',
    kubernetes: 'kubectl -n lab exec demo -c reader --'
  })) {
    let call
    const adapter = sandboxCLI({ runtime, target: 'demo', namespace: 'lab', container: 'reader' },
      async (...args) => { call = args; return { stdout } })
    assert.deepEqual(await checkSnapshot(adapter, pin), { runtime, pin, status: 'checksum-matched' })
    assert.deepEqual([call[0], ...call[1]], [...prefix.split(' '), 'sha256sum', '/sandbox/snapshot'])
    assert.equal(call[2].shell, false)
    assert.equal(call[2].timeout, 15000)
  }
  assert.equal((await checkSnapshot({ runtime: 'other', checksum: async () => stdout }, pin)).runtime, 'other')
})
test('no ambient target, arbitrary command, fallback or diagnostic leak', async () => {
  for (const target of ['--help', 'a;b', '', '../peer']) {
    assert.throws(() => sandboxCLI({ runtime: 'docker', target }), /target/)
  }
  assert.throws(() => sandboxCLI({ runtime: 'kubernetes', target: 'demo' }), /namespace/)
  assert.throws(() => sandboxCLI({ runtime: 'host', target: 'demo' }), /Unsupported/)
  let calls = 0
  const adapter = sandboxCLI({ runtime: 'openshell', target: 'demo' }, async () => {
    calls++
    throw Error('private diagnostic')
  })
  await assert.rejects(checkSnapshot(adapter, 'bad'), /Invalid/)
  await assert.rejects(checkSnapshot(adapter, pin), { message: 'Sandbox check unavailable' })
  assert.equal(calls, 1)
  for (const output of [stdout + stdout, stdout.replace(pin, '0'.repeat(64)), '', stdout.trim()]) {
    await assert.rejects(checkSnapshot({ runtime: 'other', checksum: async () => output }, pin), /not confirmed/)
  }
})
