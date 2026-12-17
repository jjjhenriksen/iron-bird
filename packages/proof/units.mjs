// Work from the decimal spelling, not a rounded floating-point product.
// The inspection contract resolves whole nanometres only.
function scale(value, factor) {
  if (!Number.isFinite(value)) throw new TypeError('Expected a finite measurement')
  const [whole, fraction = ''] = String(value).split('.')
  if (/e/i.test(String(value))) throw new TypeError('Outside inspection precision or range')
  const denominator = 10n ** BigInt(fraction.length)
  const numerator = BigInt(whole + fraction) * factor
  if (numerator % denominator !== 0n) throw new TypeError('Sub-nanometre precision')
  const mm = Number(numerator / denominator) / 1e6
  if (Math.abs(mm) > 1e6) throw new TypeError('Outside inspection range')
  return mm
}

export function toMillimetres(observation) {
  const { unit, value, expandedUncertainty } = observation
  if (unit !== 'in' && unit !== 'mm') throw new TypeError('Unsupported inspection unit')
  const factor = unit === 'in' ? 25400000n : 1000000n
  const reading = scale(value, factor)
  const spread = scale(expandedUncertainty, factor)
  if (spread < 0) throw new TypeError('Negative expanded uncertainty')
  const original = structuredClone(observation)
  if (unit === 'mm') return original
  return { ...structuredClone(original), unit: 'mm', value: reading,
    expandedUncertainty: spread, original, mmPerInch: 25.4 }
}
