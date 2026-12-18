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

export async function qualifySeparation(pin, seats, read, timeoutMs = 5000) {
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
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000)
    throw Error('Invalid separation setup')
  const executions = new Map(bindings.map(s => [s.taskId, s]))
  return checkPeerControls(bindings, async request => {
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
