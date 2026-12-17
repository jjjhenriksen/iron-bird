import { freezeCases } from '../packages/black-box/paired.mjs'

function explain({ baseline, candidate }) {
  if (baseline === candidate) return { winner:null, reason:'Same outcome' }
  if (baseline !== 'correct' && candidate !== 'correct') {
    return { winner:null, reason:'Different outcomes, neither correct' }
  }
  const winner = baseline === 'correct' ? 'baseline' : 'candidate'
  return { winner, reason:'Only ' + winner + ' was correct' }
}

// Input pin covers the ordered roster and training exclusions. The rubric
// digest is independently supplied by the plan, not inferred from agreement.
export function planDisagreements(tuning, cases, rubricPin) {
  if (typeof rubricPin !== 'string' || !/^[a-f0-9]{64}$/.test(rubricPin)) {
    throw new TypeError('Expected rubric SHA-256')
  }
  const { pin, compare } = freezeCases(tuning, cases)
  function ledger(baseline, candidate) {
    for (const run of [baseline, candidate]) {
      if (run.rubricPin !== rubricPin) throw new TypeError('Wrong rubric pin')
      // A result cannot override the run's pins or model revision.
      for (const result of run.results) {
        if (Object.keys(result).some(key => key !== 'id' && key !== 'outcome')) {
          throw new TypeError('Expected only case ID and outcome')
        }
      }
    }
    const report = compare(baseline, candidate)
    const baselineRevision = report.baseline.revision
    const candidateRevision = report.candidate.revision
    if (baselineRevision === candidateRevision) throw new TypeError('Expected distinct model revisions')
    const rows = report.pairs.map(pair => ({
      pin, rubricPin, baselineRevision, candidateRevision, ...pair, ...explain(pair)
    }))
    return { ...report, rubricPin, rows }
  }
  return Object.freeze({ pin, rubricPin, ledger })
}
