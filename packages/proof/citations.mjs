import { createHash } from 'node:crypto'
import { stableNumber } from './observation-number.mjs'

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
