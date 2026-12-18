const label = x => typeof x === 'string' && x.length > 0 && x.trim() === x
const digest = x => label(x) && /^[a-f0-9]{64}$/.test(x)

function key({ caseId, modelRevision, inputPin, settingsPin }) {
  if (!label(caseId) || !label(modelRevision) || /^(latest|unknown|pending|tbd)$/i.test(modelRevision) ||
      !digest(inputPin) || !digest(settingsPin)) throw TypeError('Expected pinned case, model, input and settings')
  return JSON.stringify([caseId, modelRevision, inputPin, settingsPin])
}

// One evidence mode per plan. Never infer the planned denominator from results.
export function repeatability(plan, results) {
  if (!Array.isArray(plan) || !plan.length || !Array.isArray(results))
    throw TypeError('Expected planned runs and results')
  const groups = new Map()
  const slots = new Map()
  for (const run of plan) {
    const cohort = key(run)
    const { runId, caseId, modelRevision, inputPin, settingsPin } = run
    if (!label(runId) || slots.has(runId)) throw TypeError('Invalid or duplicate planned run')
    if (!groups.has(cohort)) groups.set(cohort, { caseId, modelRevision, inputPin, settingsPin, runs: [] })
    const row = { runId, verdict: null }
    groups.get(cohort).runs.push(row)
    slots.set(runId, { cohort, row })
  }
  for (const result of results) {
    const slot = slots.get(result.runId)
    if (!slot || slot.cohort !== key(result) || slot.row.verdict !== null ||
        !['pass', 'fail', 'abstain'].includes(result.verdict))
      throw TypeError('Unexpected, mismatched or duplicate result')
    slot.row.verdict = result.verdict
  }
  return Array.from(groups.values(), group => {
    const counts = { pass: 0, fail: 0, abstain: 0 }
    const missing = []
    for (const { runId, verdict } of group.runs) {
      if (verdict === null) missing.push(runId)
      else counts[verdict]++
    }
    const observed = group.runs.length - missing.length
    const distinct = Object.values(counts).filter(Boolean).length
    return { ...group, planned: group.runs.length, observed, missing, counts, distinct,
      status: missing.length ? 'incomplete' : observed < 2 ? 'insufficient' :
        distinct > 1 ? 'varied' : 'unanimous' }
  })
}
