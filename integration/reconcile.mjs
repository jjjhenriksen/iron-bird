// Coordinator-private. Read a trusted persisted handle, not reviewer input.
// The host adapter supplies a bounded lookup by run ID. This restores neither
// the private reply marker nor authority to seal, retry or release a slot.
export async function reconcilePending(handle, lookup) {
  const { taskId, runId, sessionKey, status } = handle
  if (status !== 'pending' || typeof lookup !== 'function' ||
      ![taskId, runId, sessionKey].every(id => typeof id === 'string' && id.trim() === id && id)) {
    throw new TypeError('Invalid pending checkpoint or lookup')
  }
  const result = { taskId, runId, status: 'unresolved' }
  try {
    const observed = await lookup({ runId })
    const { status: state, stopReason } = observed
    if (observed.runId !== runId || observed.sessionKey !== sessionKey ||
        observed.taskId !== taskId || !['pending', 'ok', 'error'].includes(state)) return result
    if (observed.pendingError || observed.yielded || observed.missingScope ||
        observed.retryableTransportError || (state !== 'error' && observed.error)) return result
    if (state === 'ok' && stopReason !== undefined && stopReason !== 'stop') return result
    if (state === 'pending' && (observed.endedAt !== undefined ||
        observed.terminalReply !== undefined || stopReason !== undefined)) return result
    result.status = state
  } catch {
    // Missing host information is not evidence of failure or cancellation.
  }
  return result
}
