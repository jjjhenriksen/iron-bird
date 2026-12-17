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

import { checkCanary } from './sandbox.mjs'

test('a pinned fixture and two snapshot checks bracket an explicit canary refusal', async () => {
  const canary = '/ib-private/canary'
  const digest = 'a'.repeat(64)
  const denied = { code: 1, signal: null, killed: false, stdout: '',
    stderr: 'sha256sum: ' + canary + ': Permission denied\n' }
  for (const fault of [null, 'absent', 'wrong', 'allowed', 'drift', { code: 127 },
    { signal: 'SIGTERM' }, { killed: true }, { stdout: 'private' },
    { stderr: 'sha256sum: ' + canary + ': No such file or directory\n' }]) {
    const calls = []
    const reader = sandboxCLI({ runtime: 'openshell', target: 'demo' }, async (_, args, opts) => {
      calls.push(args.at(-1))
      assert.equal(opts.shell, false)
      if (args.at(-1) === canary) {
        if (fault === 'allowed') return { stdout: 'private' }
        throw { ...denied, ...fault }
      }
      return { stdout: fault === 'drift' && calls.length === 3 ? '' : stdout }
    })
    const control = fault === 'absent' ? undefined : () => fault === 'wrong' ? '' : digest + '  ' + canary + '\n'
    const result = checkCanary(reader, pin, digest, control)
    if (!fault) {
      assert.deepEqual(await result, { runtime: 'openshell', pin, status: 'canary-refused' })
      assert.deepEqual(calls, ['/sandbox/snapshot', canary, '/sandbox/snapshot'])
    } else {
      await assert.rejects(result, { message: 'Sandbox canary refusal unconfirmed' })
      if (fault === 'absent' || fault === 'wrong') assert.equal(calls.length, 0)
    }
  }
})
