import { createHash } from 'node:crypto'

// Trusted host extension for the qualification build, NOT a stock SDK API.
// A get(name) followed by delete(name) cannot implement this contract.
// The owner fences the original OpenShell handle for the whole lifetime,
// including Gateway setup operations outside the finding store.
export function instanceCustody(owner) {
  const check = ok => { if (!ok) throw Error('Reviewer instance unavailable') }
  const valid = x => typeof x === 'string' && x.length > 0 && x.trim() === x &&
    x.isWellFormed() && !x.includes('\0')
  const leases = new WeakMap()
  const issued = new Set()
  check(owner && ['assertAvailable','createForHandle','commandExact','removeExact','confirmAbsent']
    .every(k => typeof owner[k] === 'function'))
  const { assertAvailable, createForHandle, commandExact, removeExact, confirmAbsent } = owner
  const available = () => check(assertAvailable.call(owner) === true)
  available()

  async function attach(handle, claim, record, signal) {
    available()
    signal.throwIfAborted()
    check(!leases.has(handle))
    leases.set(handle, null)
    const name = handle.runtimeId
    const { ticket, scopeKey, sessionKey, facade } = claim
    check([ticket, name, scopeKey, sessionKey].every(valid))
    check(facade !== handle && Object.isFrozen(facade) && facade?.id === 'iron-bird-review' &&
      facade.runtimeId === name)
    const request = Object.freeze({ticket, name, scopeKey, sessionKey, facade})
    const result = await createForHandle.call(owner,handle,request,signal)
    const {instanceId, generation} = result
    check(result.handle === handle && result.facade === facade && result.created === true && result.name === name &&
      result.ticket === ticket && result.scopeKey === scopeKey && result.sessionKey === sessionKey &&
      valid(instanceId) && instanceId !== name && valid(generation) && !issued.has(instanceId))
    issued.add(instanceId)
    const binding = Object.freeze({ticket, name, scopeKey, sessionKey, instanceId, generation})
    const instanceDigest = createHash('sha256').update(JSON.stringify(
      ['ib33/instance', ticket, name, scopeKey, sessionKey, instanceId, generation])).digest('hex')
    // Capture even late committed creates. Never retry or adopt an uncertain one.
    record(instanceDigest)
    signal.throwIfAborted()
    available()
    check(handle.runtimeId === name)
    const lease = {binding, busy:false, disposed:false}
    leases.set(handle,lease)
    return Object.freeze({instanceDigest, async runShellCommand(command) {
      check(leases.get(handle) === lease && !lease.busy && !lease.disposed && handle.runtimeId === name)
      command.signal.throwIfAborted()
      available()
      lease.busy = true
      try {
        const result = await commandExact.call(owner,handle,binding,command)
        check(result.instanceId === instanceId && result.generation === generation &&
          result.ticket === ticket && handle.runtimeId === name)
        return result.output
      } finally { lease.busy = false }
    }})
  }
  async function remove(handle) {
    const lease = leases.get(handle)
    check(lease && !lease.busy && !lease.disposed && handle.runtimeId === lease.binding.name)
    lease.disposed = true
    const { binding } = lease
    // Called by the original host only after successful key-checked disposal.
    // Release is one-shot even on a lost acknowledgement.
    const receipt = await removeExact.call(owner,handle,binding)
    check(receipt.removed === true && receipt.instanceId === binding.instanceId &&
      receipt.ticket === binding.ticket && receipt.generation === binding.generation)
    check(await confirmAbsent.call(owner,binding) === true)
  }
  return Object.freeze({available,attach,remove})
}
