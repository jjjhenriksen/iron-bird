import { isDeepStrictEqual } from 'node:util'
import { assessEffectiveness } from '../../packages/core/effectiveness.mjs'

// Caller supplies the reviewed cohort separately from observations, on one clock.
// This assessment neither releases quarantine nor authenticates inspections.
export function assessCohort(register, action, criterion, observations = []) {
  const pin = assessEffectiveness(register, action).action
  const { serials, rule } = criterion
  if (rule !== 'all-pass' || !isDeepStrictEqual(criterion.action, pin) ||
      !Array.isArray(serials) || !serials.length || new Set(serials).size !== serials.length ||
      Array.from(serials).some(n => !Number.isSafeInteger(n) || n < 0 || n === action.serial))
    throw TypeError('Expected a pinned later-unit cohort')

  const result = { synthetic: true, criterion: structuredClone(criterion), status: 'inconclusive' }
  if (!Array.isArray(observations) || observations.length !== serials.length)
    return { ...result, reason: 'Incomplete or extra cohort records' }
  const remaining = new Set(serials)
  const ids = new Set()
  const failed = []
  for (const row of observations) {
    if (!row || !remaining.delete(row.serial) || ids.has(row.id) ||
        !isDeepStrictEqual(row.criterion, criterion) ||
        !Number.isSafeInteger(row.builtAt) || row.builtAt <= pin.completedAt ||
        row.observedAt < row.builtAt || !['pass', 'fail'].includes(row.outcome))
      return { ...result, reason: 'Missing, duplicate, stale or unrelated evidence' }
    ids.add(row.id)
    const check = assessEffectiveness(register, action, row)
    if (check.status === 'closed') continue
    if (row.outcome !== 'fail' || check.reason !== 'Effectiveness not demonstrated')
      return { ...result, reason: check.reason }
    failed.push(row.serial)
  }
  return { ...result, status: failed.length ? 'failed' : 'passed', failed }
}
