import { isDeepStrictEqual } from 'node:util'
import { flightContract } from '../packages/proof/flight.mjs'
import { verifyFlightReceipt } from '../packages/proof/receipt.mjs'

const valid = id => typeof id === 'string' && id.trim() === id && id.length > 0

// The coordinator supplies a trusted reopened trace and separately reviewed pins.
// This comparison cannot authenticate people or authorize a change.
export function checkFlightHandoff(trace, pins, packet) {
  const block = reason => ({ mode:'synthetic', status:'blocked', reason })
  const finding = trace?.finding
  const decision = trace?.disposition
  if (finding?.type !== 'finding' || finding.id !== 'duration' || finding.revision !== 1 ||
      finding.payload?.injected !== false || decision?.type !== 'disposition' ||
      decision.payload?.findingId !== finding.id || decision.payload.outcome !== 'upheld' ||
      decision.revision !== 1 || decision.projectId !== finding.projectId ||
      !valid(decision.id) || !valid(finding.projectId) || pins?.projectId !== finding.projectId)
    return block('Expected upheld revision 1 duration finding')

  const { student, directionId, buildId, runId, implementer, runner, sha256 } = pins
  if (![student, directionId, buildId, runId, implementer, runner].every(valid) ||
      new Set([directionId, buildId, runId]).size !== 3 ||
      new Set([student, implementer, runner]).size !== 3)
    return block('Separate principals and fresh references required')

  const contract = flightContract(finding.projectId, 2)
  const direction = { id:directionId, student, projectId:finding.projectId,
    findingId:finding.id, dispositionId:decision.id, action:'correct-duration', revision:2 }
  if (!isDeepStrictEqual(packet?.direction, direction)) return block('Student direction mismatch')
  const implementation = { ...contract.dependencies[0], sha256 }
  const build = { projectId:finding.projectId, directionId, runId:buildId, implementer, implementation }
  if (!isDeepStrictEqual(packet.build, build) || packet.rerun?.buildId !== buildId)
    return block('Implementation link mismatch')

  const proof = verifyFlightReceipt(contract, pins, packet.rerun)
  return { mode:'synthetic', status:proof.status, direction, build, proof }
}
