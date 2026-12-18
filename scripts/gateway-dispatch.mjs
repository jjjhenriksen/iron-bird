import { createHash, randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { launchBoundObservations } from '../integration/bound-observations.mjs'

const snapshot = '[[0.5,10],[1,30],[0.5,20]]'
const pin = 'ad51efcb4ac2a8330190dcf717f65a1b8410532b3ef8236756f85f9703d8f620'
const hash = text => createHash('sha256').update(text).digest('hex')
const id = value => typeof value === 'string' && value.length > 0 &&
  value.trim() === value && value.isWellFormed()

// Same gate for the replayed event and the real wait. Never infer missing
// identity from the query. The operator supplies an independent terminal log.
function correlate(handle, { reply, event }) {
  if (!id(event?.completionId) || !id(reply?.completionId) || !id(reply.runId) || !id(reply.sessionKey) ||
      !id(event.runId) || !id(event.sessionKey) || typeof reply.terminalReply?.text !== 'string' ||
      !id(event.textSha256)) return 'missing'
  if (reply.runId !== handle.runId || reply.sessionKey !== handle.sessionKey ||
      event.runId !== handle.runId || event.sessionKey !== handle.sessionKey) return 'foreign'
  if (event.textSha256 !== hash(reply.terminalReply.text) ||
      reply.completionId !== event.completionId) return 'mismatch'
  return 'matched'
}

export async function qualify(adapter, revision) {
  let stage = 'prerequisites'
  try {
    const { host, agentId, gatewayBuild } = adapter
    if (!id(revision) || !/^[a-f0-9]{40}$/.test(revision) || !id(gatewayBuild) ||
        !id(agentId) || typeof host?.run !== 'function' ||
        typeof host.waitForRun !== 'function' || typeof adapter.dispatchEvent !== 'function' ||
        typeof adapter.terminalEvent !== 'function') {
      throw Error()
    }
    const jobs = []
    let prior
    for (const role of ['prior', 'current']) {
      let pending, observed, promptSha256
      const transport = {
        run(request) {
          promptSha256 = hash(request.message)
          return host.run(request)
        },
        async waitForRun(request) {
          if (request.runId !== pending.handle.runId) throw Error()
          const reply = structuredClone(await host.waitForRun(request))
          if (!reply.terminalReply) return reply
          stage = 'terminal correlation'
          const event = structuredClone(await adapter.terminalEvent(request.runId))
          observed = { reply, event }
          if (correlate(pending.handle, observed) !== 'matched' ||
              event.completionId === prior?.event.completionId) throw Error()
          stage = 'candidate validation'
          return reply
        }
      }
      stage = role + ' launch'
      const reviewerId = role === 'prior' ? 'metrology' : 'statistics'
      const task = { taskId: randomUUID(), reviewerId, revision, snapshot, pin, x: 0.5 }
      pending = await launchBoundObservations(transport, agentId, pin, task, 'citations')
      const { handle, viewPin } = pending
      if (!id(handle.runId)) throw Error()
      stage = 'dispatch correlation'
      const dispatch = structuredClone(await adapter.dispatchEvent(handle.runId))
      if (dispatch?.runId !== handle.runId || dispatch.sessionKey !== handle.sessionKey ||
          dispatch.taskId !== handle.taskId || dispatch.reviewerId !== reviewerId ||
          dispatch.promptSha256 !== promptSha256) throw Error()
      if (prior) {
        stage = 'stale control'
        if (handle.runId === prior.reply.runId || handle.sessionKey === prior.reply.sessionKey ||
            correlate(handle, prior) !== 'foreign') throw Error()
      }
      // The collector is single-use. Reject the prior event at ingress,
      // without consuming the current handle or launching a replacement.
      stage = role + ' wait'
      const result = await pending.collect()
      const { event } = observed
      jobs.push({
        role, reviewerId, promptSha256, task: hash(handle.taskId), viewPin, count: result.count,
        launchRun: hash(handle.runId), launchSession: hash(handle.sessionKey),
        terminalRun: hash(event.runId), terminalSession: hash(event.sessionKey),
        completion: hash(event.completionId), textSha256: event.textSha256
      })
      prior = observed
    }
    return { status: 'matched', provenance: 'operator verification required',
      revision, node: process.version, gatewayBuildSha256: hash(gatewayBuild),
      pin, stale: 'rejected', jobs }
  } catch {
    return { status: 'blocked', stage }
  }
}

if (import.meta.main) {
  let receipt = { status: 'blocked', stage: 'operator adapter required' }
  const [, , flag, file, revision] = process.argv
  if (flag === '--disposable' && file && /^[a-f0-9]{40}$/.test(revision ?? '')) {
    try {
      const adapter = await import(pathToFileURL(file).href)
      receipt = await qualify(adapter, revision)
    } catch {
      receipt.stage = 'adapter unavailable'
    }
  }
  console.log(JSON.stringify(receipt))
  if (receipt.status !== 'matched') process.exitCode = 1
}
