import test from 'node:test'
import assert from 'node:assert/strict'
import { checkMach } from './mach-envelope.mjs'

const envelope = { minimumMach:0.2, maximumMach:0.8 }

test('closed Mach limits include both endpoints, without rounding into range', () => {
  for (const mach of [0.2, 0.5, 0.8]) {
    assert.deepEqual(checkMach(mach, envelope), { mach, ...envelope, status:'in-range', outside:null })
  }
  for (const [mach, outside] of [[0.19,'below'], [0.81,'above'], [0.8000000000000002,'above']]) {
    assert.deepEqual(checkMach(mach, envelope), { mach, ...envelope, status:'extrapolation', outside })
  }
})

test('malformed coordinates and envelopes cannot imply model coverage', () => {
  for (const bad of [NaN, Infinity, -1, '0.8', null, undefined]) {
    assert.throws(() => checkMach(bad, envelope), TypeError)
    assert.throws(() => checkMach(0.5, { ...envelope, minimumMach:bad }), TypeError)
    assert.throws(() => checkMach(0.5, { ...envelope, maximumMach:bad }), TypeError)
  }
  assert.throws(() => checkMach(0.5, { minimumMach:0.8, maximumMach:0.2 }), TypeError)
})
