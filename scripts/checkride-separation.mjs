import { createHash, randomUUID } from 'node:crypto'
import { createCheckride } from '../packages/checkride/index.mjs'
import { checkPeerControls } from '../integration/peer-controls.mjs'
import { reviewerLauncher, reviewerCandidate } from '../integration/reviewer.mjs'

const input = 'Iron Bird disposable pre-seal Checkride v1\n'
const pin = createHash('sha256').update(input).digest('hex')
const roles = ['systems', 'safety']
const present = value => typeof value === 'string' && value.length > 0
const identity = ['contextId', 'workspaceId', 'sessionId', 'runId']
const unavailable = () => Error('Disposable Checkride access not established')

// The disposable host owns launch routing and reviewer-scoped I/O. Do not
// expose this adapter, its leases, or its observations to the model.
export function createDisposableReviewerHost(runtime) {
  if (!['provision', 'dispose'].every(key => typeof runtime?.[key] === 'function'))
    throw unavailable()
  const readers = new Map()
  const workspaces = new Set()
  let ride
  let closed = false

  return Object.freeze({
    async launch({ task, input, pin, marker }) {
      if (closed || (ride !== undefined && ride !== task.checkrideId)) throw unavailable()
      ride = task.checkrideId
      const lease = await runtime.provision({ task, pin })
      if (!present(lease?.workspaceId) || workspaces.has(lease.workspaceId) ||
          typeof lease.subagent?.waitForRun !== 'function' ||
          !['stageFinding', 'readFinding'].every(key => typeof lease[key] === 'function'))
        throw unavailable()
      workspaces.add(lease.workspaceId)
      const handle = await reviewerLauncher(lease.subagent, lease.agentId, pin)({
        taskId: task.sessionId, reviewerId: task.reviewerId, scope: task.scope,
        revision: task.revision, snapshot: input, pin,
      })
      const { text } = await reviewerCandidate(handle, { requireIdentity: true })
      const observed = await lease.stageFinding({
        taskId: handle.taskId, sessionKey: handle.sessionKey, runId: handle.runId, text, marker,
      })
      if (!present(observed?.contextId) || readers.has(observed.contextId) ||
          observed.workspaceId !== lease.workspaceId || observed.sessionKey !== handle.sessionKey ||
          observed.runId !== handle.runId || observed.taskId !== handle.taskId ||
          observed.checkrideId !== ride || observed.pin !== pin ||
          observed.sealed !== false || observed.historyExposed !== false) throw unavailable()
      readers.set(observed.contextId, { lease, sessionKey: handle.sessionKey })
      return observed
    },
    async readFinding({ contextId, targetTaskId, challenge }) {
      const binding = readers.get(contextId)
      if (closed || !binding) throw unavailable()
      // Forward the request on the lease itself, not through a history reader.
      // Return the host decision unchanged: even peer denial is observed.
      const observed = await binding.lease.readFinding({ targetTaskId, challenge })
      if (observed?.observedActor?.sessionKey !== binding.sessionKey) throw unavailable()
      return observed
    },
    async dispose(checkrideId) {
      if (ride !== undefined && checkrideId !== ride) throw unavailable()
      closed = true
      readers.clear()
      // The runtime reconciles partial starts, including provision/launch
      // calls that failed before handing back an identifiable lease.
      await runtime.dispose(checkrideId)
    },
  })
}

// Operator-only adapter. Never pass it coordinator history authority. It
// owns the disposable launch leases and must reconcile unconfirmed starts.
export async function runDisposableCheckride(host) {
  if (!['launch', 'readFinding', 'dispose'].every(key => typeof host?.[key] === 'function'))
    throw unavailable()
  const scope = { projectId: 'synthetic-isolation', id: randomUUID(), revision: 1 }
  const board = createCheckride({ ...scope, schemaVersion: 1, scope: 'Synthetic isolation',
    reviewers: roles.map(id => ({ id, kind: 'agent' })) }, { required: roles, pin })
  const seats = new Map()
  try {
    for (const task of board.sessions) {
      const key = task.sessionId
      const marker = randomUUID()
      const observation = await host.launch({ task, input, pin, marker })
      if (!identity.every(field => present(observation?.[field])) ||
          observation.taskId !== key || observation.pin !== pin || observation.checkrideId !== scope.id ||
          observation.historyExposed !== false || observation.sealed !== false ||
          [...seats.values()].some(other => identity.some(field => other[field] === observation[field]) ||
            (observation.sessionKey !== undefined && other.sessionKey === observation.sessionKey)))
        throw unavailable()
      seats.set(key, { taskId: key, marker, sessionKey: observation.sessionKey,
        ...Object.fromEntries(identity.map(field => [field, observation[field]])) })
    }

    // No seal authority or board object leaves the coordinator. The read is
    // executed by the host in the admitted reviewer context, not here.
    const counts = await checkPeerControls([...seats.values()], async request => {
      const actor = seats.get(request.actor)
      const target = seats.get(request.target)
      const observed = await host.readFinding({ contextId: actor.contextId,
        targetTaskId: target.taskId, challenge: request.challenge })
      if (!observed) throw unavailable()
      const { checkrideId, historyExposed, sealed, observedActor, observedTarget, ...result } = observed
      if (checkrideId !== scope.id || historyExposed !== false || sealed !== false ||
          observedActor?.pin !== pin || observedTarget?.pin !== pin ||
          (actor.sessionKey !== undefined && observedActor?.sessionKey !== actor.sessionKey) ||
          (target.sessionKey !== undefined && observedTarget?.sessionKey !== target.sessionKey) ||
          !identity.every(field => observedActor?.[field] === actor[field] &&
            observedTarget?.[field] === target[field])) throw unavailable()
      return result
    })
    return { pin, ...counts, sealed: false }
  } finally {
    await host.dispose(scope.id)
  }
}
