import test from 'node:test'
import assert from 'node:assert/strict'
import { adminHealth } from './health.mjs'

const ok = async () => true
const ready = { storage: ok, provider: ok, sandbox: ok }
const canary = 'fixture://dummy:private@local'

test('only explicit success for all required dependencies reports healthy', async () => {
  assert.equal((await adminHealth(ready)).healthy, true)
  const probes = Object.assign(Object.create({ provider: ok }), { storage: ok, sandbox: () => false })
  assert.deepEqual(await adminHealth(probes), { synthetic: true, healthy: false,
    dependencies: { storage: 'healthy', provider: 'unconfigured', sandbox: 'unavailable' } })
  assert.equal((await adminHealth({ ...ready, provider: null })).healthy, false)
})

test('discard connection strings from keys, malformed results and errors', async () => {
  for (const provider of [canary, () => canary, () => ({ healthy: true, url: canary }),
    () => { throw Error(canary) }, async () => { throw Error(canary) }]) {
    const report = await adminHealth({ ...ready, provider, [canary]: ok })
    assert.equal(report.dependencies.provider, 'unavailable')
    assert.equal(report.healthy, false)
    assert.ok(!JSON.stringify(report).includes(canary))
  }
})

test('an unanswered probe times out without masking other states', async () => {
  const report = await adminHealth({ storage: ok, provider: () => new Promise(() => {}) }, 10)
  assert.deepEqual(report.dependencies, {
    storage: 'healthy', provider: 'unavailable', sandbox: 'unconfigured' })
})
