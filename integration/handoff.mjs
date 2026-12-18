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

// The synthetic correction protocol ends with exactly three evidence events.
// Read the records from the trace itself, never from a parallel submission.
export function checkArchivedFlightHandoff(trace, pins) {
  const blocked = { mode:'synthetic', status:'blocked', reason:'Archived correction mismatch' }
  const rows = trace?.events
  if (!pins || !Array.isArray(rows) || rows.length < 5 ||
      !isDeepStrictEqual(rows[0], trace.finding) || !trace.finding ||
      !trace.disposition || !isDeepStrictEqual(rows.at(-4), trace.disposition) ||
      new Set(rows.map(row => row?.id)).size !== rows.length) return blocked

  const steps = rows.slice(-3)
  const expected = [[pins.directionId, pins.student], [pins.buildId, pins.implementer],
    [pins.runId, pins.runner]]
  for (const [i, [id, actor]] of expected.entries()) {
    const row = steps[i]
    if (row?.type !== 'evidence' || row.projectId !== pins.projectId ||
        row.revision !== 2 || row.id !== id || row.actor !== actor ||
        row.payload?.findingId !== trace.finding.id || !row.payload.record) return blocked
  }
  const [direction, build, rerun] = steps.map(row => row.payload.record)
  return checkFlightHandoff(trace, pins, { direction, build, rerun })
}
