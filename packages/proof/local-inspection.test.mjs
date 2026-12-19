import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { inspectionDemo } from './inspection.mjs'

// Synthetic host boundary: fetch dispatch and IPC outbox only. Install before
// module loading and observe through exit. Not a network sandbox or host audit.
const probe = `
  import { writeSync } from 'node:fs'
  const calls = [], queued = []
  globalThis.fetch = async (url, options) => {
    calls.push(options?.body)
    return new Response('{}')
  }
  process.send = payload => { queued.push(payload); return true }
  process.on('exit', () => writeSync(2, JSON.stringify({ calls, queued })))
  if (process.env.CONTROL === '1') {
    process.send('synthetic')
    await fetch('https://provider.invalid', { method: 'POST', body: 'synthetic' })
  }
`
const cli = fileURLToPath(new URL('./local-inspection.mjs', import.meta.url))
function run({ contract, observation }, control = false) {
  const child = spawnSync(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(probe), cli
  ], {
    env: { CONTROL: control ? '1' : '0' }, encoding: 'utf8', timeout: 5000,
    input: JSON.stringify({ contract, observation })
  })
  assert.equal(child.status, 0, child.stderr)
  return { result: JSON.parse(child.stdout), boundary: JSON.parse(child.stderr) }
}

const { before, after } = inspectionDemo()
for (const [sample, status, interval] of [
  [after, 'accepted', [10.02, 10.04]],
  [before, 'inconclusive', [10.01, 10.07]]
]) {
  test(status + ': no provider dispatch or queued payload', () => {
    const { result, boundary } = run(sample)
    assert.deepEqual(result, { status, interval, needsObservation: status === 'inconclusive' })
    assert.deepEqual(boundary, { calls: [], queued: [] })
  })
}

test('same probe detects deliberate synthetic dispatch and enqueue', () => {
  const { result, boundary } = run(before, true)
  assert.equal(result.status, 'inconclusive')
  assert.deepEqual(boundary, { calls: ['synthetic'], queued: ['synthetic'] })
})
