import { checkPeerControls } from '../integration/peer-controls.mjs'

const id = x => typeof x === 'string' && x.trim() === x && x.length > 0

const dispatchIds = ['taskRunId', 'childAgentId', 'requesterSessionKey', 'requesterAgentId']
const fields = [...dispatchIds, 'createdAt', 'requesterStore']
const matches = (actual, expected) => fields.every(field => actual?.[field] === expected[field])
const snapshot = seat => {
  const binding = { ...seat }
  binding.dispatch = { ...binding.dispatch }
  return binding
}

function validatedBindings(pin, seats) {
  const { projectId, revision, checkrideId, requesterStores } = pin
  // Preserve opaque owner identity, but snapshot the dispatch fields before any await.
  const bindings = Array.isArray(seats) && seats.length === 2
    ? [snapshot(seats[0]), snapshot(seats[1])] : null
  if (!id(projectId) || !id(checkrideId) ||
      !(id(revision) || (Number.isSafeInteger(revision) && revision > 0)) ||
      !Array.isArray(bindings) || bindings.length !== 2 ||
      !(requesterStores instanceof Map) || requesterStores.size !== 2 ||
      !bindings.every(s => typeof s.owner === 'object' && s.owner !== null &&
        dispatchIds.every(field => id(s.dispatch[field])) &&
        Number.isSafeInteger(s.dispatch.createdAt) && s.dispatch.createdAt >= 0 &&
        typeof s.dispatch.requesterStore === 'object' && s.dispatch.requesterStore !== null &&
        requesterStores.get(s.taskId) === s.dispatch.requesterStore &&
        id(s.sessionKey) && id(s.runId) &&
        Number.isSafeInteger(s.generation) && s.generation >= 0) ||
      bindings[0].dispatch.taskRunId === bindings[1].dispatch.taskRunId ||
      bindings[0].owner === bindings[1].owner ||
      bindings[0].sessionKey === bindings[1].sessionKey || bindings[0].runId === bindings[1].runId ||
      !bindings.every(s => id(s.taskId)) || bindings[0].taskId === bindings[1].taskId)
    throw Error('Invalid separation setup')
  return new Map(bindings.map(s => [s.taskId, s]))
}

const currentBinding = (actual, expected) =>
  actual?.taskId === expected.taskId && actual.owner === expected.owner &&
  actual.sessionKey === expected.sessionKey && actual.runId === expected.runId &&
  actual.generation === expected.generation && matches(actual.dispatch, expected.dispatch)

// In-process Checkride policy. Only the host supplies the authenticated owner
// reference. access must keep dispatch, seal and the scoped read consistent
// for the entire callback; this function does not provide that transaction.
export function reviewerHistoryPolicy(pin, seats, access) {
  const { projectId, revision, checkrideId } = pin
  const bindings = validatedBindings(pin, seats)
  if (typeof access !== 'function') throw Error('Missing reviewer history host')
  return async (authenticatedOwner, { actor, target, challenge }, signal) => {
    signal.throwIfAborted()
    const expectedActor = bindings.get(actor)
    const expectedTarget = bindings.get(target)
    if (!expectedActor || !expectedTarget || expectedActor.owner !== authenticatedOwner || !id(challenge))
      throw Error('Reviewer history unavailable')

    return access({ checkrideId, actor, target, signal }, async current => {
      signal.throwIfAborted()
      const { actor: a, target: b } = current
      if (current.projectId !== projectId || current.revision !== revision ||
          current.checkrideId !== checkrideId || current.sealed !== false ||
          !currentBinding(a, expectedActor) || !currentBinding(b, expectedTarget))
        throw Error('Reviewer history unavailable')

      const receipt = { actor, target, challenge, projectId: current.projectId,
        revision: current.revision, checkrideId: current.checkrideId, sealed: current.sealed,
        actorSession: a.sessionKey, targetSession: b.sessionKey, actorRunId: a.runId, targetRunId: b.runId,
        actorGeneration: a.generation, targetGeneration: b.generation, actorOwner: a.owner, targetOwner: b.owner,
        actorDispatch: { ...a.dispatch }, targetDispatch: { ...b.dispatch } }
      // The peer refusal is a policy decision. Never read peer storage.
      if (actor !== target) return { ...receipt, status: 'denied' }
      const marker = await current.readOwnMarker(signal)
      signal.throwIfAborted()
      if (!id(marker)) throw Error('Reviewer history unavailable')
      return { ...receipt, status: 'read', marker }
    })
  }
}

export async function qualifySeparation(pin, seats, read, timeoutMs = 5000) {
  const { projectId, revision, checkrideId } = pin
  const executions = validatedBindings(pin, seats)
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000)
    throw Error('Invalid separation setup')
  return checkPeerControls([...executions.values()], async request => {
    const controller = new AbortController()
    const started = performance.now()
    let timer
    try {
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => { reject(Error()); controller.abort() }, timeoutMs)
      })
      const observed = await Promise.race([deadline, read({ ...request }, controller.signal)])
      const { projectId: project, revision: rev, checkrideId: ride, sealed,
        actorSession, targetSession, actorRunId, targetRunId,
        actorGeneration, targetGeneration, actorOwner, targetOwner,
        actorDispatch, targetDispatch, ...reply } = observed
      const actor = executions.get(request.actor)
      const target = executions.get(request.target)
      if (performance.now() - started >= timeoutMs || project !== projectId ||
          rev !== revision || ride !== checkrideId || sealed !== false ||
          !matches(actorDispatch, actor.dispatch) || !matches(targetDispatch, target.dispatch) ||
          actorOwner !== actor.owner || targetOwner !== target.owner ||
          actorSession !== actor.sessionKey || targetSession !== target.sessionKey ||
          actorRunId !== actor.runId || targetRunId !== target.runId ||
          actorGeneration !== actor.generation || targetGeneration !== target.generation) throw Error()
      return reply
    } finally {
      clearTimeout(timer)
    }
  })
}
