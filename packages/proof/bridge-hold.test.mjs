import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateBridgeHold } from './bridge-hold.mjs'

const hold = {
  projectId: 'synthetic-stick-bridge', contractId: 'load', revision: 1,
  specimen: 'A', adhesive: 'glue-1', cure: 'cured',
  spanMm: 500, supports: 'simple', placement: 'midspan',
  kind: 'hold', author: 'Synthetic observer', source: 'Synthetic log A',
  recordedAt: '2026-05-01T12:00:00Z', supervised: true, continuous: true,
  end: 'supported', minGrams: 20000, maxGrams: 20010, minMs: 60000, maxMs: 60100
}
const check = patch => evaluateBridgeHold({ ...hold, ...patch })

test('#199 inclusive lower bounds establish only the scoped synthetic hold', () => {
  const result = JSON.parse(JSON.stringify(check({})))
  assert.equal(result.synthetic, true)
  assert.equal(result.load.status, 'accepted')
  assert.equal(result.contract.minimumGrams, 20000)
  assert.equal(result.contract.minimumMs, 60000)
  assert.deepEqual(result.observation, hold)
  assert.equal(result.status, undefined)
  assert.equal(result.verdict, undefined)
})

test('#199 no photo, missing coverage, substituted conditions or supplied pass', () => {
  assert.equal(evaluateBridgeHold({ kind: 'photo' }).load.status, 'blocked')
  for (const key of Object.keys(hold)) {
    const partial = { ...hold }
    delete partial[key]
    assert.equal(evaluateBridgeHold(partial).load.status, 'blocked', key)
  }
  for (const patch of [{ kind: 'photo' }, { continuous: false }, { supervised: 'true' },
    { supervised: false }, { specimen: 'B' }, { adhesive: 'glue-2' }, { cure: 'unknown' },
    { revision: '1' }, { spanMm: 501 }, { placement: 'end' }, { end: 'unknown' },
    { status: 'accepted' }, { recordedAt: 'not a date' }, { source: '' }]) {
    assert.equal(check(patch).load.status, 'blocked', JSON.stringify(patch))
  }
})

test('#199 invalid bounds block; crossing either threshold or stopping short proves no failure', () => {
  for (const patch of [{ minGrams: -1 }, { minMs: 60000.1 }, { maxMs: 59999 },
    { maxGrams: Infinity }, { minGrams: '20000' }, { maxMs: 2 ** 53 }]) {
    assert.equal(check(patch).load.status, 'blocked')
  }
  for (const patch of [{ minGrams: 19999 }, { minMs: 59999 }, { minMs: 30000, maxMs: 31000 }]) {
    assert.equal(check(patch).load.status, 'inconclusive')
  }
})

test('#199 observed early loss rejects only the hold, not a cause or the bridge', () => {
  const loss = { end: 'lost-support', minMs: 59000, maxMs: 59999 }
  const result = check(loss)
  assert.equal(result.load.status, 'rejected')
  assert.equal(result.cause, 'unknown')
  assert.equal(result.verdict, undefined)
  assert.equal(result.status, undefined)
  assert.equal(check({ ...loss, maxMs: 60000 }).load.status, 'inconclusive')
  assert.equal(check({ ...loss, minGrams: 19999 }).load.status, 'inconclusive')
  assert.equal(check({ ...loss, continuous: false }).load.status, 'blocked')
})
