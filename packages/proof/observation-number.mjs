// Keep Proof independently runnable without importing the integration layer.
// Compare decimal values, not spelling. Reject precision loss relative to
// Number's shortest round-trip representation, not ordinary decimals like 0.1.
function decimal(token) {
  const [mantissa, exponent = '0'] = token.split(/[eE]/)
  const [integer, fraction = ''] = mantissa.replace(/^-/, '').split('.')
  const digits = (integer + fraction).replace(/^0+/, '')
  if (!digits) return '0'
  let end = digits.length
  while (digits[end - 1] === '0') end--
  const significant = digits.slice(0, end)
  const scale = Number(exponent) - fraction.length + (digits.length - significant.length)
  return (token.startsWith('-') ? '-' : '') + significant + 'e' + scale
}

export function stableNumber(key, value, context) {
  if (typeof value === 'number' &&
      (!Number.isFinite(value) || decimal(context.source) !== decimal(String(value)))) throw TypeError('Invalid observation: precision loss')
  return value
}
