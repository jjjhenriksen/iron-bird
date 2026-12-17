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
