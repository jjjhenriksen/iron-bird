import test from 'node:test'
import assert from 'node:assert/strict'
import { compareBridge } from './bridge-comparison.mjs'

const scope = {
  projectId: 'synthetic-stick-bridge', revision: 1, specimen: 'A', adhesive: 'glue-1', cure: 'cured'
}
const hold = {
  ...scope, contractId: 'load', spanMm: 500, supports: 'simple', placement: 'midspan',
  kind: 'hold', author: 'Synthetic observer', source: 'Synthetic hold log',
  recordedAt: '2026-12-16T14:00:00Z', supervised: true, continuous: true,
  end: 'supported', minGrams: 20000, maxGrams: 20010, minMs: 60000, maxMs: 60100
}
const mass = { ...scope, kind: 'weighing', grams: 417, source: 'Synthetic scale log' }
const receipt = { ...scope, kind: 'receipt-total', usdCents: 1260, source: 'Synthetic receipts' }

test('#205 compare like units; no ultimate capacity or invented cost', () => {
  const result = compareBridge({ hold, mass })
  assert.deepEqual(result.scope, scope)
  assert.equal(result.synthetic, true)
  assert.deepEqual(result.capacity, {
    unit: 'g', predicted: 22000, ultimate: 'unknown',
    observed: { status: 'lower-bound', minimum: 20000, source: hold.source }
  })
  assert.deepEqual(result.mass, {
    unit: 'g', predicted: 410, observed: { status: 'recorded', value: 417, source: mass.source }
  })
  assert.deepEqual(result.cost, {
    basis: 'materials', unit: 'USD cents', predicted: 1200, observed: { status: 'unknown' }
  })
  assert.equal(result.verdict, undefined)
})

test('#205 derive bounds from the observation, never a photo, failed run or forecast', () => {
  const capacity = patch => compareBridge({ hold: { ...hold, ...patch } }).capacity.observed
  assert.equal(capacity({ minGrams: 20005 }).minimum, 20005)
  for (const patch of [{ kind: 'photo' }, { minMs: 59999 },
    { end: 'lost-support', minMs: 50000, maxMs: 51000 }]) {
    assert.deepEqual(capacity(patch), { status: 'unknown' })
  }
  const result = compareBridge({ receipt })
  assert.equal(result.hold.load.status, 'not-run')
  assert.deepEqual(result.capacity.observed, { status: 'unknown' })
  assert.deepEqual(result.mass.observed, { status: 'unknown' })
  assert.deepEqual(result.cost.observed, { status: 'recorded', value: 1260, source: receipt.source })
})

test('#205 reject cross-specimen evidence in each slot and unsupported totals', () => {
  for (const [key, record] of Object.entries({ hold, mass, receipt })) {
    for (const patch of [{ specimen: 'B' }, { adhesive: 'glue-2' }, { revision: 2 }]) {
      assert.throws(() => compareBridge({ [key]: { ...record, ...patch } }), RangeError)
    }
  }
  for (const patch of [{ kind: 'forecast' }, { source: '' }, { usdCents: 12.5 }, { usdCents: -1 }]) {
    assert.throws(() => compareBridge({ receipt: { ...receipt, ...patch } }), TypeError)
  }
  assert.throws(() => compareBridge({ mass: { ...mass, kind: 'forecast' } }), TypeError)
})
