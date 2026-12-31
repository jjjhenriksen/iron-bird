// CR-001, original specialist board. The host authenticates the actors and
// retains its report commitment outside the journal. Replay is never authority.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { validateReceipt } from '../packages/checkride/index.mjs'
import { flightContract, verifyFlight } from '../packages/proof/flight.mjs'
import { invalidate } from '../packages/proof/records.mjs'
import { verifyFlightReceipt } from '../packages/proof/receipt.mjs'
import { openBlackBox, memoryProvider } from '../packages/black-box/index.mjs'

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const distinct = ids => ids.every(id => typeof id === 'string' && id && id === id.trim() &&
  id.isWellFormed() && !id.includes('\0')) && new Set(ids).size === ids.length
function requireLink(ok) {
  if (!ok) throw Error('Inconsistent CR-001 handoff')
}

// A single review snapshot covers both displays of the same flight. Never
// derive the input pin from reviewer prose or from the correction itself.
export function flightReviewSnapshot(projectId) {
  return { contract:flightContract(projectId,1),
    outputs:[{ id:'A', minutes:405, days:1 }, { id:'B', minutes:225, days:0 }] }
}

function review(report, pins, rows) {
  const { projectId, checkrideId, required, student, verifier, durationId, challengeId, pin } = pins
  const snapshot = flightReviewSnapshot(projectId)
  const { events, seals } = report
  requireLink(hash(report) === pins.reportSha256 && hash(snapshot) === pin &&
    report.schemaVersion === 1 && report.id === checkrideId && report.projectId === projectId &&
    report.revision === 1 && report.isolationEvidence === 'host-receipts' &&
    Array.isArray(required) && required.length === 2 && seals.length === 2 &&
    distinct([...required, student, verifier, 'fixture']) && events.length === 9 &&
    same(events,rows.slice(0,events.length)) && rows.every(e => e.projectId === projectId &&
      e.source === 'checkride:'+checkrideId))
  const [label, first, second, objection, dates, kept, dissent, elapsed, fix] = events
  requireLink(events.every(e => e.revision === 1) && label.type === 'finding' &&
    label.id === 'label' && label.actor === 'fixture' &&
    same(label.payload,{text:'Remove +1 day',injected:true,sessionId:null}))
  const prior = []
  requireLink(distinct([first.actor,second.actor]) && distinct([first.id,second.id]) &&
    same(report.conclusions, [label, first, second].map(({id}) => ({
      findingId:id, status:id === 'label' ? 'overturned' : id === durationId ? 'upheld' : 'unknown'
    }))))
  requireLink(Number.isSafeInteger(pins.issuedAt) && pins.issuedAt > 0)
  for (const [i, finding] of [first,second].entries()) {
    const seat = seals[i]
    const time = Date.parse(seat.sealedAt)
    requireLink(Number.isFinite(time) && new Date(time).toISOString() === seat.sealedAt &&
      seat.schemaVersion === 1 && required.includes(seat.reviewerId) && seat.revision === 1 &&
      seat.id === seat.sessionId && seat.scope === report.scope && seat.projectId === projectId &&
      seat.checkrideId === checkrideId && finding.type === 'finding' &&
      finding.actor === seat.reviewerId && finding.id === seat.sessionId &&
      same(seat.findingIds,[finding.id]) && finding.payload.injected === false &&
      finding.payload.sessionId === seat.sessionId && seat.runId === seat.receipt.runHash &&
      same(validateReceipt(seat.receipt, seat, pin, pins.issuedAt, time, prior),seat.receipt))
    prior.push(seat)
  }
  requireLink([first.id,second.id].includes(durationId) &&
    seals[0].receipt.deniedAt <= seals[1].receipt.deniedAt &&
    Date.parse(seals[1].receipt.deniedAt) <= Date.parse(seals[0].sealedAt) &&
    seals[0].sealedAt <= seals[1].sealedAt && seals[1].sealedAt <= objection.timestamp)
  const [a] = snapshot.contract.cases
  requireLink(objection.type === 'challenge' && objection.payload.findingId === label.id &&
    objection.id === challengeId && objection.actor === student &&
    [a.departure,a.arrival].every(t => objection.payload.text.includes(t)))
  const before = dates.payload.record
  const expected = verifyFlight(snapshot.contract, { authorized:true,
    runner:({id}) => snapshot.outputs.find(o => o.id === id) })
  requireLink(distinct([before.id]) && Number.isFinite(Date.parse(before.recordedAt)) &&
    same(before,{...expected,id:before.id,recordedAt:before.recordedAt}) &&
    dates.payload.challengeId === objection.id && dates.payload.proofResultId === before.id &&
    !Object.hasOwn(elapsed.payload,'challengeId') && !Object.hasOwn(elapsed.payload,'proofResultId'))
  for (const [id, proof, decision, outcome] of [
    [label.id,dates,kept,'overturned'], [durationId,elapsed,fix,'upheld']
  ]) {
    requireLink(proof.type === 'evidence' && proof.payload.findingId === id &&
      proof.actor === verifier && same(proof.payload.record,before) &&
      decision.type === 'disposition' && decision.actor === verifier &&
      decision.payload.findingId === id && decision.payload.outcome === outcome &&
      same(decision.payload.evidenceIds,[proof.id]))
  }
  requireLink(dissent.type === 'dissent' && dissent.payload.kind === 'dissent' &&
    dissent.payload.findingId === label.id && required.includes(dissent.actor))
  return {before, dispositionId:fix.id, dissentId:dissent.id}
}

function buildContract(pins, dispositionId, correction, direction, build) {
  const { projectId, durationId, student } = pins
  const { directionId,buildId,runId,implementer,runner,sha256 } = correction
  requireLink(correction.authorized === true && typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256) &&
    distinct([student,...pins.required,implementer,runner,'fixture']) && implementer !== pins.verifier &&
    distinct([directionId,buildId,runId]))
  const contract = flightContract(projectId,2)
  const implementation = {...contract.dependencies[0],sha256}
  requireLink(same(direction,{id:directionId,student,projectId,findingId:durationId,
    dispositionId,action:'correct-duration',revision:2}) &&
    same(build,{projectId,directionId,runId:buildId,implementer,implementation}))
  return contract
}

// Read-only preflight on the original review, before handing the inputs to
// an independently authorized runner. No expected answers or executable bytes.
export function flightRerunInputs(report,pins,archive,correction,direction,build) {
  const pending = checkFlightReview(report,pins,archive)
  requireLink(pending.status === 'awaiting-direction')
  const contract = buildContract(pins,pending.links.dispositionId,correction,direction,build)
  requireLink(distinct([correction.directionId,correction.buildId,correction.runId,...report.events.map(e=>e.id)]))
  return contract.cases.map(({id,departure,arrival})=>({id,departure,arrival}))
}

// The three revision-2 events are an atomic Black Box batch, or absent.
// Compare against host-reviewed identifiers, never placeholder finding names.
// A host can check its proposed batch in memory before committing it.
export function checkFlightReview(report, pins, archive, correction) {
  const scope = { mode:'synthetic', authenticated:false }
  const box = openBlackBox({provider:memoryProvider()})
  try {
    const rows = JSON.parse(archive)
    requireLink(JSON.stringify(rows) === archive && box.importJSON(archive) === rows.length)
    const { before, dispositionId, dissentId } = review(report,pins,rows)
    const { durationId, student, challengeId } = pins
    const links = { durationId, dispositionId, challengeId, dissentId }
    if (rows.length === report.events.length && correction === undefined)
      return {...scope,status:'awaiting-direction',links,before}
    requireLink(rows.length === report.events.length+3)
    const { directionId,buildId,runId,implementer,runner } = correction
    requireLink(distinct([directionId,buildId,runId,...report.events.map(e=>e.id)]) &&
      hash(rows) === correction.archiveSha256)
    const [direction,build,rerun] = rows.slice(-3).map((e,i) => {
      requireLink(e.type === 'evidence' && e.revision === 2 && e.payload.findingId === durationId &&
        e.id === [directionId,buildId,runId][i] && e.actor === [student,implementer,runner][i])
      return e.payload.record
    })
    const contract = buildContract(pins,dispositionId,correction,direction,build)
    requireLink(rerun.buildId === buildId)
    const after = verifyFlightReceipt(contract,correction,rerun)
    requireLink(after.status === 'passed' || after.status === 'failed')
    const [stale] = invalidate([before],contract.dependencies)
    return {...scope,status:after.status,links,before,stale,after}
  } catch {
    return {...scope,status:'blocked',reason:'Incomplete or inconsistent CR-001 evidence'}
  } finally { box.close() }
}
