import test from 'node:test'
import assert from 'node:assert/strict'
import { compareCouponAxes } from './coupon.mjs'

const coupon = { materialDeg: 0, loadDeg: 0 }

test('longitudinal comparison survives a common rotation or axis reversal', () => {
  for (const loadDeg of [90, -90, 270]) {
    assert.deepEqual(compareCouponAxes(coupon, { materialDeg: 90, loadDeg }), {
      sourceAxis: 'longitudinal', targetAxis: 'longitudinal', aligned: true
    })
  }
})

test('rotating only the material by a quarter turn blocks transfer', () => {
  for (const materialDeg of [90, -90]) {
    assert.deepEqual(compareCouponAxes(coupon, { materialDeg, loadDeg: 0 }), {
      sourceAxis: 'longitudinal', targetAxis: 'transverse', aligned: false
    })
  }
})

test('no rounding or implicit alignment for unsupported orientations', () => {
  const oblique = { materialDeg: 1, loadDeg: 0 }
  assert.equal(compareCouponAxes(oblique, oblique).aligned, false)
  for (const loadDeg of [undefined, '0', NaN, 0.1, 2 ** 53]) {
    assert.throws(() => compareCouponAxes(coupon, { materialDeg: 0, loadDeg }), TypeError)
  }
})

test('full turn distinguishes fixed load from common rotation', () => {
  const transverse = { materialDeg: 0, loadDeg: 90 }
  for (let materialDeg = 0; materialDeg < 360; materialDeg++) {
    const fixed = { materialDeg, loadDeg: 0 }
    assert.equal(compareCouponAxes(coupon, fixed).aligned, [0, 180].includes(materialDeg))
    assert.equal(compareCouponAxes(transverse, fixed).aligned, [90, 270].includes(materialDeg))
    assert.equal(compareCouponAxes(coupon, { materialDeg, loadDeg: materialDeg }).aligned, true)
    assert.equal(compareCouponAxes(transverse, { materialDeg, loadDeg: materialDeg + 90 }).aligned, true)
  }
})
