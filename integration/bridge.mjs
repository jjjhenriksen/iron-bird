import { validateReceipt } from '../packages/checkride/index.mjs'
import { createHash } from 'node:crypto'
import { openBlackBox } from '../packages/black-box/index.mjs'
import { validateEnvelope } from '../packages/core/index.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
const present = value => typeof value === 'string' && value.trim().length > 0

function explicitReceipt(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Unverified host receipt')
  const receipt = {}
  for (const key of ['reviewerId', 'revision', 'pin', 'fresh', 'isolated', 'readOnly',
    'runId', 'externalSessionId', 'findings', 'taskId', 'peerAccess', 'denialHash', 'deniedAt']) {
    const field = Object.getOwnPropertyDescriptor(raw, key)
    if (!field || !Object.hasOwn(field, 'value')) throw Error('Unverified host receipt')
    receipt[key] = field.value
  }
  return receipt
}

// Host, not reviewer text, must attest isolation, provenance and grants.
// Never give reviewers the board, fixture objections or one another's output.
export async function collect(board, snapshot, run) {
  if (typeof run !== 'function' || !present(snapshot) || !snapshot.isWellFormed()) throw Error('Missing host or snapshot')
  const pin = digest(snapshot)
  const pending = []
  const sessions = new Set()
  const runs = new Set()
  for (const task of board.sessions) {
    const { reviewerId, sessionId, scope, revision } = task
    const dispatchedAt = Date.now()
    const result = explicitReceipt(await run({ taskId: sessionId, reviewerId, scope, revision, snapshot, pin }))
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
  // still validates at seal time; finding validation is not transactional.
  for (const { sessionId, rows, receipt } of pending) board.seal(sessionId, rows, receipt)
  const receipts = pending.map(entry => entry.receipt)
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
