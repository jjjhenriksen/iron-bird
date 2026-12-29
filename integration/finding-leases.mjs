// Scoped-read half of the disposable Checkride adapter (efc29a5). Use the
// original launch, never redispatch. The host owns principals and enforcement;
// no coordinator-side store or transcript reader can issue a denial.
import { createHash, randomUUID } from 'node:crypto'
import { checkPeerControls } from './peer-controls.mjs'

const hash = value => createHash('sha256').update(value).digest('hex')
const required = value => { if (!value) throw Error('Reviewer lease unavailable') }
const identity = ['sessionKey','sessionId','runId','workspaceId','contextId','taskId']
function same(seat, observed) {
  return observed?.checkrideId === seat.ride && observed.pin === seat.pin &&
    observed.sealed === false && observed.historyExposed === false &&
    identity.every(k => typeof observed[k] === 'string' && observed[k].trim() && observed[k] === seat[k])
}

export async function qualifyFindings(batch, inputs, revalidate, bounded) {
  const seats = new Map()
  required(batch.length === 2)
  for (const { task, reply } of batch) {
    const seat = inputs.get(task.reviewerId)
    required(seat && seat.lease && seat.pin === reply.pin && task.sessionId === reply.taskId &&
      task.reviewerId === reply.reviewerId && task.revision === reply.revision &&
      seat.runId === reply.runId && seat.sessionKey === reply.sessionKey &&
      seat.taskId === task.sessionId && task.checkrideId === seat.ride)
    const marker = randomUUID()
    const binding = await bounded(seat.lease.stageFinding({
      taskId:seat.taskId, runId:seat.runId, sessionKey:seat.sessionKey, text:reply.text, marker
    }))
    const observed = { ...seat, task, marker, contextId:binding?.contextId }
    required(same(observed,binding))
    for (const key of identity) required(![...seats.values()].some(other => other[key] === observed[key]))
    seats.set(seat.taskId, observed)
  }
  const counts = await checkPeerControls([...seats.values()], async ({actor,target,challenge}) => {
    const a = seats.get(actor)
    const b = seats.get(target)
    await revalidate()
    // Only the originating lease selects the actor. Neither expected markers
    // nor a caller-selected identity may be sent in a read request.
    const observation = await bounded(a.lease.readFinding({ targetTaskId:target, challenge }))
    const { checkrideId, historyExposed, sealed, observedActor, observedTarget, ...result } = observation
    required(checkrideId === a.ride && historyExposed === false && sealed === false &&
      same(a,observedActor) && same(b,observedTarget))
    if (result.status === 'denied') a.challenge = challenge
    return result
  })
  await revalidate()
  const receipts = []
  for (const s of seats.values()) {
    required(s.challenge && s.fresh && s.readOnly)
    // Only the trusted provider may attest the actual execution and refusal.
    // A plugin-produced hash of an in-memory policy check is NOT a receipt.
    const evidence = await bounded(s.lease.denialReceipt({challenge:s.challenge}))
    required(evidence?.challenge === s.challenge && same(s,evidence.observedActor) &&
      evidence.receipt?.runHash === hash(s.runId) && evidence.receipt.sessionHash === hash(s.sessionKey))
    receipts.push(structuredClone(evidence.receipt))
  }
  await revalidate()
  return { counts, receipts }
}
