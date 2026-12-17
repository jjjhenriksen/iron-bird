import test from 'node:test'
import assert from 'node:assert/strict'
import { importVoltage } from './multimeter.mjs'

const sample = { instrument: 'Synthetic DMM 1', circuit: 'Divider B', point: 'TP2',
  reference: 'GND', source: 'synthetic notebook row 4', mode: 'DC',
  unit: 'mV', value: -123.4, range: 200, uncertainty: 0.5 }

test('manual voltage round-trips offline without unit conversion or approval', () => {
  const reading = importVoltage({ ...sample, status: 'passed', calibrated: true })
  assert.deepEqual(reading, { ...sample, kind: 'manual-voltage', status: 'unverified' })
  assert.deepEqual(importVoltage(JSON.parse(JSON.stringify(reading))), reading)
  assert.equal(importVoltage({ ...sample, mode: 'AC RMS', value: 2, range: 2, unit: 'V' }).value, 2)
})

test('a photo cannot replace a number or circuit context', () => {
  assert.throws(() => importVoltage({ ...sample, source: 'meter.jpg', value: undefined }), /reading/)
  for (const key of Object.keys(sample)) {
    assert.throws(() => importVoltage({ ...sample, [key]: undefined }), key)
  }
  assert.throws(() => importVoltage({ ...sample, reference: '  ' }), /reference/)
})

test('reject incompatible scale, mode and invalid numeric inputs', () => {
  for (const patch of [{ range: 0 }, { range: 100 }, { uncertainty: -1 },
    { value: '12' }, { value: null }, { value: NaN }, { range: Infinity },
    { unit: 'A' }, { mode: 'AC RMS' }]) {
    assert.throws(() => importVoltage({ ...sample, ...patch }))
  }
})
