import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectionDemo, inspect, toMillimetres } from '../packages/proof/index.mjs'

const { contract, observation } = inspectionDemo().before
// One tick = 0.00001 inch = 254 nm. All generated integers are below 2^53.
const mm = ticks => ticks * 254 / 1e6

function* boundaries(seed) {
  let state = seed
  function draw(limit) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state % limit
  }
  const center = 10000 + draw(90001)
  const width = 2 + draw(999)
  for (const radius of [0, 1 + draw(width - 1), width]) {
    for (const side of [-1, 1]) {
      // Place the far or near endpoint on the boundary, then move the
      // tolerance by one nm without requiring fractional-nm observations.
      for (const distance of new Set([width - radius, width + radius])) {
        const reading = center + side * distance
        for (const delta of [-1, 0, 1]) {
          yield { seed, center, width, reading, radius, delta }
        }
      }
    }
  }
}

function check(c, decide = result => result.status) {
  const { center, width, reading, radius, delta } = c
  const tolerance = width * 254 + delta
  const scope = { ...contract, nominal: mm(center), tolerance: tolerance / 1e6 }
  // Exact center-distance oracle, independent of converted endpoints.
  const distance = Math.abs(reading - center)
  const expected = (distance + radius) * 254 <= tolerance ? 'accepted'
    : (distance - radius) * 254 > tolerance ? 'rejected' : 'inconclusive'
  for (const unit of ['in', 'mm']) {
    const encode = unit === 'in' ? ticks => ticks / 100000 : mm
    const input = { ...observation, unit, value: encode(reading), expandedUncertainty: encode(radius) }
    const result = inspect(scope, toMillimetres(input))
    const label = JSON.stringify({ ...c, unit })
    assert.deepEqual(result.interval, [mm(reading - radius), mm(reading + radius)], label)
    assert.equal(decide(result), expected, label)
  }
}

test('equivalent inch and mm intervals agree with exact boundary decisions', t => {
  let count = 0
  for (let seed = 0; seed < 64; seed++) {
    for (const c of boundaries(seed)) {
      check(c)
      count++
    }
  }
  assert.equal(count, 64 * 30)
  t.diagnostic(count + ' synthetic pairs; seeds 0–63')
})

test('seed 0 detects strict containment at either inclusive endpoint', () => {
  function strict({ interval: [lo, hi], allowed: [min, max], status }) {
    return status === 'accepted' && !(lo > min && hi < max) ? 'inconclusive' : status
  }
  const witnesses = [...boundaries(0)].filter(c => c.radius === 0 && c.delta === 0)
  assert.equal(witnesses.length, 2)
  for (const c of witnesses) {
    check(c)
    assert.throws(() => check(c, strict), {
      code: 'ERR_ASSERTION', expected: 'accepted', actual: 'inconclusive'
    })
  }
})
