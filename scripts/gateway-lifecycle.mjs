import { createHash } from 'node:crypto'

const hash = value => createHash('sha256').update(value, 'utf8').digest('hex')
const id = value => typeof value === 'string' && value.length > 0 &&
  value.trim() === value && value.isWellFormed()

const absentOrFalse = (record, key) => !Object.hasOwn(record, key) || record[key] === false

// Test-only sink for one already scoped lifecycle terminal stream. Arm before
// launch; compare with the returned handle only after the stream is drained.
// No wait input, transcript lookup, ambient subscriptions or raw output.
export function captureLifecycle() {
  let seen = false
  let closed = false
  let evidence

  function observe(event) {
    if (closed) throw Error('Capture closed')
    if (seen) {
      evidence = undefined
      return
    }
    seen = true
    try {
      const snapshot = structuredClone(event)
      const { stream, runId, sessionKey, sessionId, data } = snapshot
      const { terminalReply: reply, terminalReceipt: receipt } = data
      if (stream !== 'lifecycle' || data.phase !== 'end' || !id(runId) || !id(sessionKey) ||
          (data.status !== undefined && data.status !== 'ok') || data.error != null ||
          (Object.hasOwn(snapshot, 'sessionId') && !id(sessionId)) ||
          !absentOrFalse(data, 'aborted') || !absentOrFalse(data, 'yielded') ||
          !absentOrFalse(data, 'pendingError') || !absentOrFalse(data, 'sourceReplyDelivered') ||
          Object.hasOwn(data, 'timeoutPhase') ||
          data.stopReason !== 'stop' || reply?.disposition !== 'visible' ||
          reply.modelRouteChange !== undefined || typeof reply.text !== 'string' ||
          !reply.text.trim() || !reply.text.isWellFormed()) return

      const result = { runSha256: hash(runId), sessionKeySha256: hash(sessionKey),
        textSha256: hash(reply.text) }
      if (receipt !== undefined) {
        if (receipt.runId !== runId || !id(receipt.sessionId) || !id(receipt.turnId) ||
            (sessionId !== undefined && receipt.sessionId !== sessionId) ||
            receipt.terminalDisposition !== 'visible' || receipt.rerouted !== false ||
            !absentOrFalse(receipt, 'sourceReplyDelivered')) return
        result.turnSha256 = hash(receipt.turnId)
        result.sessionIdSha256 = hash(receipt.sessionId)
      }
      evidence = result
    } catch {
      // Never return private event data or diagnostics on malformed input.
    }
  }

  function finish(handle) {
    if (closed) throw Error('Capture closed')
    closed = true
    const { runId, sessionKey } = handle ?? {}
    if (!evidence || !id(runId) || !id(sessionKey) ||
        evidence.runSha256 !== hash(runId) || evidence.sessionKeySha256 !== hash(sessionKey)) {
      return { status: 'blocked', reason: 'No unique matching visible terminal' }
    }
    // Turn and transcript routing identifiers are not delivery completions.
    return { status: 'blocked', reason: 'Independent completion correlation required', evidence }
  }
  return { observe, finish }
}
