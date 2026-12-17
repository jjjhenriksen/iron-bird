// CR-003: synthetic, closed uncertainty intervals. For an exact observation,
// supply equal bounds. Omit a criterion only when its evidence is missing.
function record(input, keys) {
  if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
      Reflect.ownKeys(input).some(key => !keys.includes(key) ||
        !Object.hasOwn(Object.getOwnPropertyDescriptor(input, key), 'value'))) {
    throw new TypeError('Expected a plain record with only ' + keys.join(', '))
  }
}

function evaluate(input, key, limit, valid) {
  if (!Object.hasOwn(input, key)) return { limit, status: 'unknown' }
  const bounds = input[key]
  record(bounds, ['lower', 'upper'])
  if (!Object.hasOwn(bounds, 'lower') || !Object.hasOwn(bounds, 'upper'))
    throw new TypeError('Both uncertainty bounds required for ' + key)
  const { lower, upper } = bounds
  if (!valid(lower) || !valid(upper) || lower < 0 || lower > upper)
    throw new RangeError('Invalid uncertainty bounds for ' + key)

  // An upper bound touching the limit still admits noncompliance.
  const status = upper < limit ? 'passed' : lower >= limit ? 'failed' : 'inconclusive'
  return { lower, upper, limit, status }
}

export function bridgeLimits(input = {}) {
  record(input, ['grams', 'usdCents'])
  return {
    synthetic: true,
    grams: evaluate(input, 'grams', 500, Number.isFinite),
    usdCents: evaluate(input, 'usdCents', 1500, Number.isSafeInteger)
  }
}
