import { createHash } from 'node:crypto'
import { stableNumber } from './observation-number.mjs'

// The coordinator supplies the expected digest independently of the claim.
// Compare finite JS numbers exactly, not decimal tokens or tolerance bands.
export function recount(snapshot, pin, x, claimed) {
  if (typeof snapshot !== 'string' || !snapshot.isWellFormed() ||
      createHash('sha256').update(snapshot).digest('hex') !== pin) {
    throw Error('Observation snapshot mismatch')
  }
  if (!Number.isFinite(x) || !Number.isSafeInteger(claimed) || claimed < 0) {
    throw Error('Invalid coordinate or count')
  }
  const rows = JSON.parse(snapshot, stableNumber)
  if (!Array.isArray(rows) || !rows.length) throw Error('Missing observations')
  let observed = 0
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2 || !row.every(Number.isFinite)) {
      throw Error('Invalid observation')
    }
    if (row[0] === x) observed++
  }
  return { pin, x, claimed, observed, matches:observed === claimed }
}
