import { reviewerCandidate } from './reviewer.mjs'

// Opt-in, nonempty numerical reports only. Internal consistency is not
// source verification: compare the cited rows against the pinned snapshot
// separately before relying on any observation. Never seal here.
export async function observationCandidate(handle) {
  const { taskId, text } = await reviewerCandidate(handle)
  try {
    const body = JSON.parse(text, stableNumber)
    // Only four keys and numeric leaves are permitted. Each field has one
    // colon, so also reject duplicate keys hidden by JSON.parse.
    if (!['count', 'matched', 'minY', 'maxY'].every(k => Object.hasOwn(body, k)) ||
        text.split(':').length !== 5) throw Error()
    const { count, matched, minY, maxY } = body
    if (!Array.isArray(matched) || !matched.length || matched.length !== count) throw Error()
    let last = 0
    let low = Infinity
    let high = -Infinity
    for (const pair of matched) {
      if (!Array.isArray(pair) || pair.length !== 2) throw Error()
      const [id, y] = pair
      if (!Number.isSafeInteger(id) || id <= last || !Number.isFinite(y)) throw Error()
      last = id
      low = Math.min(low, y)
      high = Math.max(high, y)
    }
    if (low !== minY || high !== maxY) throw Error()
    return { taskId, count, matched, minY, maxY }
  } catch {
    throw Error('Invalid observation candidate')
  }
}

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

function stableNumber(key, value, context) {
  if (typeof value === 'number' &&
      (!Number.isFinite(value) || decimal(context.source) !== decimal(String(value)))) throw Error()
  return value
}
