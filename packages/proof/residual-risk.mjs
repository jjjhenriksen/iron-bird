import { isDeepStrictEqual } from 'node:util'
import { evaluateBridgeHold, holdContract } from './bridge-hold.mjs'
import { nonblank } from './records.mjs'

// Synthetic Proof instance of the FMEA pattern, not an import of the
// stick-bridge worksheet or trade. No evidence transfers between projects.
const { projectId, revision, specimen, adhesive, cure } = holdContract
const scope = { projectId, revision, specimen, adhesive, cure, joint: 'J3' }
const control = {
  ...scope, modeId: 'F1', id: 'C1', checkId: 'V1', owner: 'build lead'
}
const check = {
  ...scope, id: 'V1', controlId: control.id, owner: 'independent verifier'
}

// The verifier supplies freshness and a joint finding covering the entire
// linked hold. Proof checks consistency, not identity or physical truth.
export function reviewResidualRisk(implementation, result) {
  const report = (reason, evidence) => ({
    synthetic: true, control: { ...control }, check: { ...check },
    residualRisk: 'open', decision: 'pending', reviewEligible: Boolean(evidence),
    reason, evidence
  })
  if (!isDeepStrictEqual(implementation, { ...control, status: 'implemented' })) {
    return report('Require implemented C1 for this build and owner.')
  }
  const { cureLog, jointLog, hold } = result ?? {}
  if (!isDeepStrictEqual(result, {
    ...check, status: 'passed', freshness: 'current', cureCompliant: true,
    noSeparationThroughout: true, recordedAt: hold?.recordedAt, cureLog, jointLog, hold
  }) || !nonblank(cureLog) || !nonblank(jointLog)) {
    return report('Require a current V1 pass with cure and time-linked J3 evidence.')
  }
  const run = evaluateBridgeHold(hold)
  if (run.load.status !== 'accepted') {
    return report('V1 requires a matching supervised hold: ' + run.load.reason)
  }
  return report('Build lead may review residual risk. Twisting remains unaddressed.', {
    cureLog, jointLog, observation: run.observation
  })
}
