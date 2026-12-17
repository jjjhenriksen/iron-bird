// Input is a trusted evaluator's JSON report, never project-supplied policy.
// No code execution, policy updates or writes: eligibility is advisory only.
const stages = ['observe', 'propose', 'trial', 'verify', 'promote']

function exact(record, names) {
  return record && Object.getPrototypeOf(record) === Object.prototype
    && Reflect.ownKeys(record).length === names.length
    && names.every(name => Object.hasOwn(record, name))
}
const text = value => typeof value === 'string' && !!value.trim()

export function eligibleForPromotion(report) {
  if (!exact(report, ['candidateId', 'target', 'stages'])
    || !text(report.candidateId) || report.target !== 'review-checklist'
    || !Array.isArray(report.stages) || report.stages.length !== stages.length) return false
  const evidence = new Set()
  for (const [index, stage] of stages.entries()) {
    const step = report.stages[index]
    if (!exact(step, ['stage', 'actor', 'evidenceId', 'passed'])
      || step.stage !== stage || !text(step.actor) || !text(step.evidenceId)
      || step.passed !== true || evidence.has(step.evidenceId)) return false
    evidence.add(step.evidenceId)
  }
  const [, proposal, trial, verification, approval] = report.stages
  return ![proposal.actor, trial.actor].includes(verification.actor)
    && ![proposal.actor, trial.actor, verification.actor].includes(approval.actor)
}
