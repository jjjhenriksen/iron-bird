// Offline JSON record. Range is the positive full scale; uncertainty is
// absolute. Both use the reading's unit. No conversion or calibration claim.
export function importVoltage(record) {
  const { instrument, circuit, point, reference, source, mode, unit,
    value, range, uncertainty } = record ?? {}
  for (const [key, field] of Object.entries({ instrument, circuit, point, reference, source })) {
    if (typeof field !== 'string' || !field.trim() || field.trim() !== field || !field.isWellFormed()) {
      throw Error('Invalid multimeter ' + key)
    }
  }
  if (!['DC', 'AC RMS'].includes(mode) || !['mV', 'V'].includes(unit)) {
    throw Error('Unsupported voltage mode or unit')
  }
  if (![value, range, uncertainty].every(Number.isFinite) ||
      range <= 0 || uncertainty < 0 || Math.abs(value) > range ||
      (mode === 'AC RMS' && value < 0)) {
    throw Error('Invalid reading, range or uncertainty')
  }
  return Object.freeze({ kind: 'manual-voltage', status: 'unverified',
    instrument, circuit, point, reference, source, mode, unit, value, range, uncertainty })
}
