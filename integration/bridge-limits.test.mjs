import test from 'node:test'
import assert from 'node:assert/strict'
import { bridgeLimits } from './bridge-limits.mjs'

const interval = (lower, upper = lower) => ({ lower, upper })

test('CR-003 checks supplied intervals independently, without an overall verdict', () => {
  assert.deepEqual(bridgeLimits({ grams: interval(499.5, 499.9), usdCents: interval(1500) }), {
    synthetic: true,
    grams: { lower: 499.5, upper: 499.9, limit: 500, status: 'passed' },
    usdCents: { lower: 1500, upper: 1500, limit: 1500, status: 'failed' }
  })
  const result = bridgeLimits({ grams: interval(500), usdCents: interval(1498, 1499) })
  assert.equal(result.grams.status, 'failed')
  assert.equal(result.usdCents.status, 'passed')
})

for (const [key, limit, other] of [['grams', 500, 'usdCents'], ['usdCents', 1500, 'grams']]) {
  test(key + ': distinguish strict failure, uncertainty and missing evidence', () => {
    const status = bounds => bridgeLimits({ [key]: bounds })[key].status
    assert.equal(status(interval(0)), 'passed')
    assert.equal(status(interval(limit - 1)), 'passed')
    assert.equal(status(interval(limit - 1, limit)), 'inconclusive')
    assert.equal(status(interval(limit - 1, limit + 1)), 'inconclusive')
    assert.equal(status(interval(limit)), 'failed')
    assert.equal(status(interval(limit, limit + 1)), 'failed')
    assert.equal(status(interval(limit + 1)), 'failed')
    assert.deepEqual(bridgeLimits({ [other]: interval(1) })[key], { limit, status: 'unknown' })
    assert.equal(bridgeLimits()[key].status, 'unknown')
  })

  test(key + ': malformed evidence cannot become unknown or pass', () => {
    for (const invalid of [null, undefined, 1, [], {}, { lower: 1 }, { upper: 2 },
      interval(-1, 2), interval(3, 2), interval(NaN), interval(0, Infinity),
      interval('1'), interval(false), { ...interval(1), unit: 'kg' }]) {
      assert.throws(() => bridgeLimits({ [key]: invalid }), /record|bounds/)
    }
  })
}

test('reject fractional or unsafe cents, other units and non-data inputs', () => {
  for (const cents of [1499.5, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => bridgeLimits({ usdCents: interval(cents) }), RangeError)
  for (const input of [null, [], { dollars: interval(14) }, Object.create({ grams: interval(1) }),
    { get grams() { throw Error('should not read getter') } }])
    assert.throws(() => bridgeLimits(input), TypeError)
})
