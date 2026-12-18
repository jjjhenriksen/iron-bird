import { createHash } from 'node:crypto'

const hash = text => createHash('sha256').update(text).digest('hex')
const id = value => typeof value === 'string' && value.length > 0 &&
  value.trim() === value && value.isWellFormed()

// Same gate for the replayed event and the real wait. Never infer missing
// identity from the query. The operator supplies an independent terminal log.
export function correlate(handle, { reply, event } = {}) {
  if (!id(handle?.runId) || !id(handle?.sessionKey) || !id(event?.completionId) || !id(reply?.completionId) || !id(reply.runId) || !id(reply.sessionKey) ||
      !id(event.runId) || !id(event.sessionKey) || (typeof reply.terminalReply?.text !== 'string' || !reply.terminalReply.text.isWellFormed()) ||
      !id(event.textSha256)) return 'missing'
  if (reply.runId !== handle.runId || reply.sessionKey !== handle.sessionKey ||
      event.runId !== handle.runId || event.sessionKey !== handle.sessionKey) return 'foreign'
  if (event.textSha256 !== hash(reply.terminalReply.text) ||
      reply.completionId !== event.completionId) return 'mismatch'
  return 'matched'
}

// The second source must be provisioned by the host, not derived from reply.
// Return exact bytes to a private board intake; this grants no seal authority.
export async function collectTerminalEvidence(handle, { wait, observe }) {
  if (typeof wait !== 'function' || typeof observe !== 'function') throw Error('Missing terminal sources')
  const { runId, sessionKey } = handle
  if (!id(runId) || !id(sessionKey)) throw Error('Invalid terminal binding')
  const binding = Object.freeze({ runId, sessionKey })
  const reply = structuredClone(await wait(binding))
  if (reply?.status !== 'ok' || reply.stopReason !== 'stop' ||
      reply.terminalReply?.disposition !== 'visible' || !reply.terminalReply.text?.trim() ||
      reply.error || reply.yielded || reply.pendingError || reply.missingScope ||
      reply.retryableTransportError || reply.terminalReply.modelRouteChange !== undefined) {
    throw Error('No visible terminal reply')
  }
  const event = structuredClone(await observe(binding))
  if (correlate(binding, { reply, event }) !== 'matched') throw Error('Terminal evidence mismatch')
  return Object.freeze({ completionId: reply.completionId, text: reply.terminalReply.text,
    textSha256: event.textSha256 })
}
