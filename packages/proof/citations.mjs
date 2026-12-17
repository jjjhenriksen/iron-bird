import { createHash } from 'node:crypto'

// Coordinator supplies a trusted digest and a normalized JSON table of [x,y]
// pairs. Citations are JSON [one-based row number,y] pairs in source order.
// Exact JS numeric equality; no tolerance, prose extraction or source attestation.
export function checkCitations(snapshot, pin, x, citations) {
  if (typeof snapshot !== 'string' || !snapshot.isWellFormed() ||
      createHash('sha256').update(snapshot).digest('hex') !== pin) {
    throw Error('Observation snapshot mismatch')
  }
  if (!Number.isFinite(x) || typeof citations !== 'string') throw TypeError('Invalid query')
  const rows = JSON.parse(snapshot, stableNumber)
  const claims = JSON.parse(citations, stableNumber)
  const pair = row => Array.isArray(row) && row.length === 2 && row.every(Number.isFinite)
  if (!Array.isArray(rows) || !rows.length || !rows.every(pair)) throw TypeError('Invalid table')
  if (!Array.isArray(claims) || !claims.every(row => pair(row) && Number.isSafeInteger(row[0]))) {
    throw TypeError('Invalid citations')
  }
  const expected = rows.flatMap(([a,b], i) => a === x ? [[i + 1,b]] : [])
  const matches = expected.length === claims.length &&
    expected.every(([id,y], i) => claims[i][0] === id && claims[i][1] === y)
  return { pin, x, expectedCount:expected.length, citedCount:claims.length, matches }
}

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

function stableNumber(key, value, context) {
  if (typeof value === 'number' &&
      (!Number.isFinite(value) || decimal(context.source) !== decimal(String(value)))) throw TypeError('Observation precision loss')
  return value
}
