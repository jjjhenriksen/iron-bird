import test from 'node:test'
import assert from 'node:assert/strict'
import { averageWatts } from './thermal.mjs'

test('average power over one complete cycle including duty endpoints', () => {
  assert.equal(averageWatts(10, 25), 2.5)
  assert.equal(averageWatts(10, 0), 0)
  assert.equal(averageWatts(10, 100), 10)
  assert.equal(averageWatts(20, 12.5), 2.5)
})

test('reject invalid inputs rather than clamping duty', () => {
  for (const duty of [-1, 100.01, Infinity, NaN, '25', null]) {
    assert.throws(() => averageWatts(10, duty), RangeError)
  }
  for (const watts of [-1, Infinity, NaN, '10']) {
    assert.throws(() => averageWatts(watts, 25), RangeError)
  }
})

test('average matches energy summed over eight one-second steps', () => {
  for (const watts of [0, 1, 10, 20]) {
    for (let on = 0; on <= 8; on++) {
      let joules = 0
      for (let second = 0; second < 8; second++) {
        if (second < on) joules += watts
      }
      assert.equal(averageWatts(watts, on * 12.5), joules / 8)
    }
  }
})
