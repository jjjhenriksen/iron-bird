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
    if (observed.runId === runId && observed.sessionKey === sessionKey &&
        observed.taskId === taskId && ['pending', 'ok', 'error'].includes(observed.status)) {
      result.status = observed.status
    }
  } catch {
    // Missing host information is not evidence of failure or cancellation.
  }
  return result
}
