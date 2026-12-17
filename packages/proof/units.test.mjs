import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectionDemo, inspect, toMillimetres } from './index.mjs'

const { contract, observation } = inspectionDemo().before
const input = { ...observation, unit: 'in', value: 0.394, expandedUncertainty: 0.001 }

test('#102 convert both quantities and retain the original through inspection and JSON', () => {
  const original = structuredClone(input)
  const converted = toMillimetres(input)
  assert.deepEqual(input, original)
  assert.notEqual(converted.original, input)
  assert.deepEqual(converted, { ...input, unit: 'mm', value: 10.0076,
    expandedUncertainty: 0.0254, original, mmPerInch: 25.4 })
  const result = JSON.parse(JSON.stringify(inspect(contract, converted)))
  assert.deepEqual(result.observation, converted)
  assert.deepEqual(result.interval, [9.9822, 10.033])
  assert.equal(result.status, 'accepted')
  assert.deepEqual(toMillimetres(converted), converted)
})

test('#102 reject unsupported units and unsafe conversions without rounding', () => {
  for (const patch of [{ unit: 'unknown' }, { unit: null }, { value: '1' },
    { value: Infinity }, { expandedUncertainty: -1 }, { expandedUncertainty: 0.000001 }]) {
    assert.throws(() => toMillimetres({ ...input, ...patch }), TypeError)
  }
})

test('leaving uncertainty in inches would falsely accept a crossing interval', () => {
  const converted = toMillimetres({ ...input, expandedUncertainty: 0.002 })
  const actual = inspect(contract, converted)
  assert.deepEqual(actual.interval, [9.9568, 10.0584])
  assert.equal(actual.status, 'inconclusive')
  const mutant = inspect(contract, { ...converted, expandedUncertainty: 0.002 })
  assert.deepEqual(mutant.interval, [10.0056, 10.0096])
  assert.equal(mutant.status, 'accepted')
})

test('converted containment matches source endpoints across both tolerance limits', () => {
  // One thousandth of an inch is 254 ten-thousandths of a millimetre.
  for (let m = 390; m <= 398; m++) {
    for (let r = 0; r <= 3; r++) {
      const low = (m - r) * 254
      const high = (m + r) * 254
      const converted = toMillimetres({ ...input, value:m / 1000, expandedUncertainty:r / 1000 })
      const result = inspect(contract, converted)
      assert.deepEqual(result.interval, [low / 10000, high / 10000])
      assert.equal(result.status === 'accepted', low >= 99500 && high <= 100500)
    }
  }
})
