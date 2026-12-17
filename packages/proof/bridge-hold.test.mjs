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

test('sampled holds require coverage with no gap over two seconds', () => {
  const ticks = Array.from({ length:61 }, (_, i) => i * 1000)
  const assess = sampleTimesMs => check({ sampleTimesMs })
  const full = assess(ticks)
  assert.equal(full.load.status, 'accepted')
  assert.equal(assess(ticks.filter(t => t !== 30000)).load.status, 'accepted')
  const gap = assess(ticks.filter(t => t <= 28000 || t >= 32000))
  assert.equal(gap.load.status, 'blocked')
  assert.match(gap.load.reason, /gap/)
  for (const bad of [null, [], ticks.slice(1), ticks.slice(0,-1), [0,0,...ticks],
    [0,1000,999,...ticks.slice(2)], [0,2001,...ticks.slice(3)], [...ticks,61000]]) {
    assert.equal(assess(bad).load.status, 'blocked')
  }
  ticks[1] = 0
  assert.equal(full.observation.sampleTimesMs[1], 1000)
})

test('every interior sample omission distinguishes 2000 from 2001 ms', () => {
  const ticks = Array.from({ length: 61 }, (_, i) => i * 1000)
  for (let i = 1; i < ticks.length - 1; i++) {
    const sampleTimesMs = ticks.toSpliced(i, 1)
    assert.equal(check({ sampleTimesMs }).load.status, 'accepted')
    // Keep the start and end fixed even for the last gap.
    if (i === ticks.length - 2) sampleTimesMs[i - 1]--
    else sampleTimesMs[i]++
    const { load } = check({ sampleTimesMs })
    assert.equal(load.status, 'blocked')
    assert.match(load.reason, /gap/)
  }
})
