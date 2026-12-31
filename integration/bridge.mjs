import { sealPair, validateReceipt } from '../packages/checkride/index.mjs'
import { createHash } from 'node:crypto'
import { openBlackBox } from '../packages/black-box/index.mjs'
import { validateEnvelope } from '../packages/core/index.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
const present = value => typeof value === 'string' && value.trim().length > 0

function explicitFields(raw, keys) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Unverified host receipt')
  const receipt = {}
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(raw, key)
    if (!field || !Object.hasOwn(field, 'value')) throw Error('Unverified host receipt')
    receipt[key] = field.value
  }
  return receipt
}

const identity = ['taskId', 'reviewerId', 'revision', 'pin', 'runId', 'externalSessionId']
const audit = ['denialHash', 'deniedAt']
const receiptKeys = [...identity, ...audit, 'fresh', 'isolated', 'readOnly', 'findings', 'peerAccess']

// Synthetic coordinator contract only. The adapter owns deadlines and cleanup.
// Matching declarations do not authenticate actors or establish live isolation.
export async function collectPaired(board, snapshot, adapter) {
  const { receipts } = await sealPaired(board, snapshot, adapter)
  return { receipts, reveal: board.reveal() }
}

// Keep the board in the trusted coordinator. Only that coordinator should
// authorize and call board.reveal() after inspecting the seal receipts.
export async function sealPaired(board, snapshot, { prepare, read, finish, exactReplies = false }) {
  if (![prepare, read, finish].every(fn => typeof fn === 'function') ||
      !present(snapshot) || !snapshot.isWellFormed()) throw Error('Missing paired adapter or snapshot')
  // Standalone replay ships the sequential bridge without the probe helper.
  const { checkPeerControls } = await import('./peer-controls.mjs')
  const tasks = board.sessions
  if (tasks.length !== 2 || tasks[0].revision !== tasks[1].revision ||
      tasks[0].reviewerId === tasks[1].reviewerId || tasks[0].sessionId === tasks[1].sessionId)
    throw Error('Expected two distinct reviewers on one revision')
  const pin = digest(snapshot)
  const seats = new Map()
  for (const { sessionId:taskId, reviewerId, revision, scope } of tasks) {
    const expected = { taskId, reviewerId, revision, pin }
    const dispatchedAt = Date.now()
    const seat = explicitFields(await prepare({ ...expected, scope, snapshot }), [...identity, 'marker'])
    if (Object.keys(expected).some(k => seat[k] !== expected[k]) ||
        ![seat.runId, seat.externalSessionId].every(x => present(x) && x.trim() === x) ||
        [...seats.values()].some(s => s.runId === seat.runId || s.externalSessionId === seat.externalSessionId))
      throw Error('Invalid paired context')
    seats.set(taskId, { ...seat, dispatchedAt })
  }

  const hashes = new Set()
  await checkPeerControls([...seats.values()], async request => {
    const started = Date.now()
    const observation = await read({ ...request })
    const seat = seats.get(request.actor)
    const peer = request.actor !== request.target
    const keys = peer ? ['runId', 'externalSessionId', ...audit] : ['runId', 'externalSessionId']
    const binding = explicitFields(observation, keys)
    if (binding.runId !== seat.runId || binding.externalSessionId !== seat.externalSessionId) throw Error()
    if (peer) {
      const { denialHash, deniedAt } = binding
      const time = Date.parse(deniedAt)
      if (typeof denialHash !== 'string' || !/^[a-f0-9]{64}$/.test(denialHash) || hashes.has(denialHash) ||
          typeof deniedAt !== 'string' || !(time >= started && time >= seat.dispatchedAt && time <= Date.now()) ||
          new Date(time).toISOString() !== deniedAt) throw Error()
      hashes.add(denialHash)
      Object.assign(seat, { denialHash, deniedAt })
    }
    const reply = { ...observation }
    for (const key of keys) delete reply[key]
    return reply
  })
  return collectVerified(board, snapshot, finish, tasks, seats, exactReplies)
}

// One acceptance path: six authenticated reads, both correlated terminal replies,
// then paired sealing. Host adapters are responsible for authenticating both sources.
export async function collectPairedTerminal(board, snapshot, { prepare, read, finish, wait, observe }) {
  if (![prepare, read, finish, wait, observe].every(fn => typeof fn === 'function'))
    throw Error('Missing live acceptance adapter')
  const { adaptGatewayTerminal, collectTerminalEvidence } = await import('./terminal-evidence.mjs')
  const handles = new Map()
  const completions = new Set()
  return collectPaired(board, snapshot, {
    exactReplies:true,
    async prepare(task) {
      const seat = await prepare(task)
      const binding = explicitFields(seat, ['runId', 'externalSessionId'])
      handles.set(task.taskId, Object.freeze({ runId:binding.runId, sessionKey:binding.externalSessionId }))
      return seat
    },
    async read(request) {
      const actor = handles.get(request.actor)
      const target = handles.get(request.target)
      const result = await read(Object.freeze({ ...request, runId:actor.runId,
        agentSessionKey:actor.sessionKey, sessionReadScopeKey:actor.sessionKey,
        targetSessionKey:target.sessionKey }))
      const route = explicitFields(result, ['route', 'actorSessionKey', 'targetSessionKey'])
      if (route.route !== 'reviewer-history' || route.actorSessionKey !== actor.sessionKey ||
          route.targetSessionKey !== target.sessionKey) throw Error('Unbound reviewer history read')
      const { route:_, actorSessionKey:__, targetSessionKey:___, ...observation } = result
      return observation
    },
    async finish(task) {
      const handle = handles.get(task.taskId)
      const result = await wait(handle)
      const settled = await observe(handle)
      const native = adaptGatewayTerminal(handle, result, settled)
      const evidence = await collectTerminalEvidence(handle, {
        wait:() => native.reply, observe:() => native.event
      })
      if (completions.has(evidence.completionId) || evidence.text.includes(String.fromCharCode(0)))
        throw Error('Invalid terminal reply for board intake')
      completions.add(evidence.completionId)
      const receipt = explicitFields(await finish(task), receiptKeys.filter(key => key !== 'findings'))
      return { ...receipt, findings:[{ id:task.taskId, text:evidence.text }] }
    }
  })
}

// Host entry point: only native, reviewer-scoped reads can supply denial evidence.
export async function collectGatewayCheckride(board, snapshot, {
  prepare, resolveBinding, createHistoryTool, requestAsReviewer, wait, observe
}) {
  if (![prepare, resolveBinding, wait, observe].every(fn => typeof fn === 'function') ||
      (typeof createHistoryTool === 'function') === (typeof requestAsReviewer === 'function'))
    throw Error('Missing native Checkride adapter')
  const { gatewayReviewerHistory } = await import('./gateway-reviewer-history.mjs')
  const generations = new Map()
  const profiles = new Map()
  const resolveStableBinding = async taskId => {
    const binding = await resolveBinding(taskId)
    if (!present(binding?.sessionId) ||
        (generations.has(taskId) && generations.get(taskId) !== binding.sessionId))
      throw Error('Reviewer session generation changed')
    if (requestAsReviewer) {
      if (!present(binding.profileId) ||
          (profiles.has(taskId) && profiles.get(taskId) !== binding.profileId))
        throw Error('Reviewer profile changed')
      profiles.set(taskId, binding.profileId)
    }
    generations.set(taskId, binding.sessionId)
    return binding
  }
  const nativeRead = requestAsReviewer
    ? (await import('./stock-reviewer-history.mjs')).stockReviewerHistory({
      resolveBinding:resolveStableBinding, requestAsReviewer })
    : gatewayReviewerHistory({ resolveBinding:resolveStableBinding, createHistoryTool })
  const denials = new Map()
  const seats = new Map()
  const taskByRun = new Map()
  return collectPairedTerminal(board, snapshot, {
    async prepare(task) {
      const seat = await prepare(task)
      seats.set(task.taskId, seat)
      taskByRun.set(seat.runId, task.taskId)
      return seat
    },
    async read(request) {
      const evidence = await nativeRead(request)
      if (evidence.status === 'denied') denials.set(request.actor, evidence)
      return evidence
    },
    async wait(handle) {
      const result = await wait(handle)
      if (result?.terminalReceipt?.sessionId !== generations.get(taskByRun.get(handle.runId)))
        throw Error('Terminal receipt differs from reviewer history generation')
      return result
    },
    observe,
    async finish(task) {
      const seat = seats.get(task.taskId)
      const { denialHash, deniedAt } = denials.get(task.taskId)
      for (const [id, expected] of seats) {
        const binding = await resolveStableBinding(id)
        if (binding.runId !== expected.runId || binding.sessionKey !== expected.externalSessionId ||
            binding.marker !== expected.marker || binding.readOnly !== true)
          throw Error('Reviewer binding changed before seal')
      }
      const { taskId, reviewerId, revision, pin, runId, externalSessionId } = seat
      return { taskId, reviewerId, revision, pin, runId, externalSessionId, denialHash, deniedAt,
        peerAccess:'denied', fresh:true, isolated:true, readOnly:true }
    }
  })
}

// Host, not reviewer text, must attest isolation, provenance and grants.
// Never give reviewers the board, fixture objections or one another's output.
export async function collect(board, snapshot, run) {
  if (typeof run !== 'function' || !present(snapshot) || !snapshot.isWellFormed()) throw Error('Missing host or snapshot')
  return collectVerified(board, snapshot, run, board.sessions)
}

async function collectVerified(board, snapshot, run, tasks, seats, exactReplies) {
  const pin = digest(snapshot)
  const pending = []
  const sessions = new Set()
  const runs = new Set()
  for (const task of tasks) {
    const { reviewerId, sessionId, scope, revision } = task
    const seat = seats?.get(sessionId)
    const dispatchedAt = seat?.dispatchedAt ?? Date.now()
    const result = explicitFields(await run({ taskId: sessionId, reviewerId, scope, revision, snapshot, pin }), receiptKeys)
    if (seat && [...identity, ...audit].some(key => result[key] !== seat[key]))
      throw Error('Receipt differs from paired evidence')
    const { runId, externalSessionId, findings } = result
    if (result.taskId !== sessionId || result.reviewerId !== reviewerId || result.pin !== pin || result.revision !== revision ||
        result.fresh !== true || result.isolated !== true || result.readOnly !== true ||
        !present(runId) || !present(externalSessionId) || runs.has(runId.trim()) ||
        sessions.has(externalSessionId.trim()) || !Array.isArray(findings)) {
      throw Error('Unverified host receipt')
    }
    sessions.add(externalSessionId.trim())
    runs.add(runId.trim())
    const { taskId, fresh, isolated, readOnly, peerAccess, denialHash, deniedAt } = result
    if (typeof deniedAt !== 'string' || !(Date.parse(deniedAt) >= dispatchedAt)) {
      throw Error('denial outside reviewer dispatch window')
    }
    const receipt = { taskId, reviewerId, revision, pin, fresh, isolated, readOnly,
      peerAccess, denialHash, deniedAt, runHash: digest(runId.trim()),
      sessionHash: digest(externalSessionId.trim()) }
    validateReceipt(receipt, task, pin, dispatchedAt, Date.now(), pending)
    pending.push({ sessionId, rows:findings.map(({ id, text }) => ({ id, text })), receipt })
  }
  // No board mutation until every isolation receipt passes. Checkride
  // aborts partial pairs; sequential callers retain per-session recovery.
  if (seats) sealPair(board, pending, { exactReplies })
  else for (const { sessionId, rows, receipt } of pending) board.seal(sessionId, rows, receipt)
  const receipts = pending.map(entry => entry.receipt)
  if (seats) return { receipts }
  return { receipts, reveal: board.reveal() }
}

export function replayPacket(packet, path) {
  const { projectId, events } = validateEnvelope(packet)
  if (!present(path) || path === ':memory:' || !events?.length ||
      events.some(event => event.projectId !== projectId)) throw Error('Expected scoped persistent replay')
  const writer = openBlackBox({ path })
  try {
    writer.importJSON(JSON.stringify(events))
  } finally { writer.close() }
  const reader = openBlackBox({ path })
  try {
    const exported = JSON.parse(reader.exportJSON(projectId))
    return { exported, metrics: reader.metrics(projectId),
      traces: events.filter(e => e.type === 'finding').map(e => reader.trace(projectId, e.id)) }
  } finally { reader.close() }
}
