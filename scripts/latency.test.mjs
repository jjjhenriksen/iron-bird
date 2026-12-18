import test from 'node:test'
import assert from 'node:assert/strict'
import { score } from './latency.mjs'

const sample = ms => ({ ms, ok: true })
const run = [sample(1000), ...Array.from({ length: 30 }, (_, i) => sample(30 - i))]

test('cold is separate; nearest ranks are 15 and 29, not the maximum', () => {
  assert.deepEqual(score(run), { cold: 1000, p50: 15, p95: 29, failures: 0, regression: false })
  assert.ok(score(run.with(0, sample(1001))).regression)
  assert.ok(score(run.map(() => sample(51))).regression)
  assert.ok(score(run.with(1, sample(101)).with(2, sample(101))).regression)
})

test('fast failures still regress and missing timings block', () => {
  const failed = score(run.with(1, { ms: 1, ok: false }))
  assert.equal(failed.failures, 1)
  assert.ok(failed.regression)
  assert.throws(() => score(run.slice(1)), /Blocked/)
  assert.throws(() => score(run.with(5, sample(NaN))), /Blocked/)
})
