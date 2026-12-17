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

test('adjacent floating-point values remain on the correct side of each limit', () => {
  // The bit pattern increases with value for these positive finite doubles.
  for (const [limit, below, above] of [
    [envelope.minimumMach, 'below', null],
    [envelope.maximumMach, null, 'above']
  ]) {
    const view = new DataView(new ArrayBuffer(8))
    view.setFloat64(0, limit)
    const bits = view.getBigUint64(0)
    for (const [step, outside] of [[-1n, below], [1n, above]]) {
      view.setBigUint64(0, bits + step)
      const mach = view.getFloat64(0)
      assert.deepEqual(checkMach(mach, envelope), {
        mach, ...envelope, outside, status: outside ? 'extrapolation' : 'in-range'
      })
    }
  }
})
