import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectRun, planDigest } from './stand.mjs'

const plan = { project: 'Synthetic wing', revision: 'S1', procedure: 'Sweep angle of attack',
  inputDigest: 'a'.repeat(64) }
const auth = { planDigest: planDigest(plan), authorizationRef: 'approval-1' }
const receipt = { ...auth, runId: 'sim-1', resultRef: 'table-1' }

test('planning and referencing approval never produce a result', () => {
  assert.deepEqual(inspectRun(plan), { planDigest: auth.planDigest, state: 'planned', result: null })
  assert.deepEqual(inspectRun(plan, auth), { ...auth, state: 'authorization-referenced', result: null })
  assert.throws(() => inspectRun(plan, undefined, receipt), /Missing authorization/)
})

test('a matching receipt records an unverified result reference, not a pass', () => {
  const reordered = Object.fromEntries(Object.entries(plan).reverse())
  assert.deepEqual(inspectRun(reordered, auth, receipt), { ...auth, state: 'receipt-recorded',
    result: { runId: 'sim-1', resultRef: 'table-1', status: 'unverified' } })
  for (const patch of [{ authorizationRef: 'other' }, { runId: '' }, { resultRef: ' ' }, { pass: true }]) {
    assert.throws(() => inspectRun(plan, auth, { ...receipt, ...patch }))
  }
})

test('changing any plan field invalidates prior authorization and receipt', () => {
  for (const change of [{ project: 'other' }, { revision: 'S2' }, { procedure: 'hold' },
    { inputDigest: 'b'.repeat(64) }]) {
    const next = { ...plan, ...change }
    assert.throws(() => inspectRun(next, auth), /Authorization plan mismatch/)
    const reauthorized = { ...auth, planDigest: planDigest(next) }
    assert.throws(() => inspectRun(next, reauthorized, receipt), /Run receipt mismatch/)
  }
  assert.throws(() => inspectRun({ ...plan, inputDigest: 'invalid' }))
  assert.throws(() => inspectRun({ ...plan, result: 'pass' }))
})
