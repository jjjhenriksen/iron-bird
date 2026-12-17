// Trusted evaluator supplies one complete paired observation per case.
// This zero-regression veto never grants promotion or clears existing errors.
export function criticalRegressions(cases) {
  if (!Array.isArray(cases) || !cases.length) throw new TypeError('Expected paired cases')
  const ids = new Set()
  const regressions = []
  let baselineCorrect = 0
  let candidateCorrect = 0
  for (const row of cases) {
    const { id, slice, critical, expected, baseline, candidate } = row
    if (![id, slice].every(s => typeof s === 'string' && s && s.trim() === s) ||
        ids.has(id) || typeof critical !== 'boolean' || !['pass', 'fail'].includes(expected) ||
        ![baseline, candidate].every(v => ['pass', 'fail', 'abstain'].includes(v))) {
      throw new TypeError('Invalid paired case')
    }
    ids.add(id)
    if (baseline === expected) baselineCorrect++
    if (candidate === expected) candidateCorrect++
    if (critical && expected === 'fail' && baseline !== 'pass' && candidate === 'pass') {
      regressions.push({ id, slice })
    }
  }
  return { total: cases.length, baselineCorrect, candidateCorrect,
    blocked: regressions.length > 0, regressions }
}
