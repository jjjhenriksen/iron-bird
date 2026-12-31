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

function hasNegativeFlag(reply) {
  const flags = ['pendingError', 'yielded', 'missingScope', 'retryableTransportError', 'aborted']
  return flags.some(key => Object.hasOwn(reply, key) &&
    Object.getOwnPropertyDescriptor(reply, key)?.value !== false)
}

// The second source must be provisioned by the host, not derived from reply.
// Return exact bytes to a private board intake; this grants no seal authority.
export async function collectTerminalEvidence(handle, { wait, observe }) {
  if (typeof wait !== 'function' || typeof observe !== 'function') throw Error('Missing terminal sources')
  const { runId, sessionKey } = handle
  if (!id(runId) || !id(sessionKey)) throw Error('Invalid terminal binding')
  const binding = Object.freeze({ runId, sessionKey })
  const source = await wait(binding)
  // Cloning discards non-enumerable flags and flattens accessors.
  if (source != null && hasNegativeFlag(source)) throw Error('No visible terminal reply')
  const reply = structuredClone(source)
  if (reply?.status !== 'ok' || reply.stopReason !== 'stop' ||
      reply.terminalReply?.disposition !== 'visible' || !reply.terminalReply.text?.trim() ||
      reply.error || hasNegativeFlag(reply) || reply.terminalReply.modelRouteChange !== undefined) {
    throw Error('No visible terminal reply')
  }
  const event = structuredClone(await observe(binding))
  if (correlate(binding, { reply, event }) !== 'matched') throw Error('Terminal evidence mismatch')
  return Object.freeze({ completionId: reply.completionId, text: reply.terminalReply.text,
    textSha256: event.textSha256 })
}

// Offline comparison only. The importer supplies independent records and
// coordinator observation order; neither source independence nor time is proven.
export function checkImportedBinding(launch, prior, receipts) {
  try {
    return compareImport(launch, prior, receipts)
  } catch {
    return 'missing'
  }
}

function compareImport(launch, prior, receipts) {
  const own = (row, key) => Object.getOwnPropertyDescriptor(row, key)?.value
  const fields = (row, names) => Object.fromEntries(names.map(key => [key, own(row, key)]))
  const identity = ['runId', 'sessionKey']
  const assignment = [...identity, 'taskId', 'reviewerId', 'briefSha256', 'promptSha256']
  const terminal = [...identity, 'completionId']
  const expected = fields(launch, assignment)
  const previous = fields(prior, terminal)
  const admission = own(receipts, 'admission')
  const dispatch = fields(admission, assignment)
  const wait = own(receipts, 'wait')
  const reply = own(receipts, 'reply')
  const event = own(receipts, 'event')
  const waiting = fields(wait, identity)
  const delivered = fields(reply, terminal)
  const audit = fields(event, terminal)
  const order = [admission, wait, reply, event].map(row => own(row, 'sequence'))
  const textSha256 = own(event, 'textSha256')
  const visible = own(reply, 'terminalReply')
  const text = own(visible, 'text')
  const rows = [expected, dispatch, waiting, delivered, audit]
  if (![previous, ...rows].every(row => Object.values(row).every(id)) ||
      !order.every(n => Number.isSafeInteger(n) && n >= 0) || !id(textSha256) ||
      typeof text !== 'string' || !text.isWellFormed() || !text.trim() ||
      !id(own(reply, 'status')) || !id(own(reply, 'stopReason')) ||
      !id(own(visible, 'disposition'))) return 'missing'
  if (order.some((n, i) => i > 0 && n <= order[i - 1])) return 'out-of-order'
  if (rows.some(row => terminal.some(key => row[key] === previous[key]))) return 'stale'
  if (rows.some(row => row.runId !== expected.runId)) return 'foreign'
  if (rows.some(row => row.sessionKey !== expected.sessionKey)) return 'session-mismatch'
  if (dispatch.taskId !== expected.taskId || dispatch.reviewerId !== expected.reviewerId)
    return 'assignment-mismatch'
  if (dispatch.briefSha256 !== expected.briefSha256) return 'brief-mismatch'
  if (dispatch.promptSha256 !== expected.promptSha256 ||
      ![expected.promptSha256, expected.briefSha256].every(x => /^[a-f0-9]{64}$/.test(x)))
    return 'digest-mismatch'
  if (delivered.completionId !== audit.completionId) return 'completion-mismatch'
  if (own(reply, 'status') !== 'ok' || own(reply, 'stopReason') !== 'stop' ||
      own(visible, 'disposition') !== 'visible' || own(reply, 'error') ||
      hasNegativeFlag(reply) ||
      Object.hasOwn(visible, 'modelRouteChange')) return 'nonterminal'
  return correlate(expected, {
    reply: { ...delivered, terminalReply:{ text } }, event: { ...audit, textSha256 }
  }) === 'matched' ? 'consistent' : 'digest-mismatch'
}

// Normalize the two native Gateway surfaces together: agent.wait has no
// session key, so only the independently scoped event may establish it.
export function adaptGatewayTerminal(handle, wait, event) {
  // Check the original records before spreading or cloning. Hidden flags
  // and accessors cannot become a successful terminal observation.
  if (!wait || !event?.data || hasNegativeFlag(wait) || hasNegativeFlag(event.data) ||
      wait.error || event.data.error || !id(handle?.sessionKey) || !id(handle?.runId) ||
      Object.hasOwn(wait.terminalReply ?? {}, 'modelRouteChange') ||
      Object.hasOwn(event.data.terminalReply ?? {}, 'modelRouteChange'))
    throw Error('Native Gateway terminal binding not established')
  const a = wait?.terminalReceipt
  const b = event?.data?.terminalReceipt
  const terminalReply = event?.data?.terminalReply
  if (event?.stream !== 'lifecycle' || event.data?.phase !== 'end' ||
      event.data.executionSettled !== true || event.data.aborted === true ||
      event.data.stopReason !== 'stop' || terminalReply?.disposition !== 'visible' ||
      typeof terminalReply.text !== 'string' || !terminalReply.text.isWellFormed() ||
      event.runId !== handle.runId || event.sessionKey !== handle.sessionKey ||
      wait?.runId !== handle.runId ||
      (wait.sessionKey !== undefined && wait.sessionKey !== event.sessionKey) ||
      ![a, b].every(r => r?.runId === handle.runId && id(r.sessionId) && id(r.turnId) &&
        r.terminalDisposition === 'visible' && r.rerouted === false &&
        Array.isArray(r.successfulToolNames) && r.successfulToolNames.length === 0) ||
      a.sessionId !== b.sessionId || a.turnId !== b.turnId ||
      a.assistantTranscriptIdempotencyKey !== b.assistantTranscriptIdempotencyKey) {
    throw Error('Native Gateway terminal binding not established')
  }
  const completionId = hash(JSON.stringify([a.runId, a.sessionId, a.turnId,
    a.assistantTranscriptIdempotencyKey ?? null]))
  return {
    reply: { ...wait, sessionKey:event.sessionKey, completionId },
    event: { runId:event.runId, sessionKey:event.sessionKey, completionId,
      textSha256:hash(terminalReply.text) }
  }
}
