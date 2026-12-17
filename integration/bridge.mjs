import { createHash } from 'node:crypto'
import { openBlackBox } from '../packages/black-box/index.mjs'
import { validateEnvelope } from '../packages/core/index.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
const present = value => typeof value === 'string' && value.trim().length > 0

function explicitReceipt(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Unverified host receipt')
  const receipt = {}
  for (const key of ['reviewerId', 'revision', 'pin', 'fresh', 'isolated', 'readOnly',
    'runId', 'externalSessionId', 'findings']) {
    const field = Object.getOwnPropertyDescriptor(raw, key)
    if (!field || !Object.hasOwn(field, 'value')) throw Error('Unverified host receipt')
    receipt[key] = field.value
  }
  return receipt
}

// Host, not reviewer text, must attest isolation, provenance and grants.
// Never give reviewers the board, fixture objections or one another's output.
export async function collect(board, snapshot, run) {
  if (typeof run !== 'function' || !present(snapshot)) throw Error('Missing host or snapshot')
  const pin = digest(snapshot)
  const receipts = []
  const sessions = new Set()
  const runs = new Set()
  for (const { reviewerId, sessionId, scope, revision } of board.sessions) {
    const result = explicitReceipt(await run({ reviewerId, scope, revision, snapshot, pin }))
    const { runId, externalSessionId, findings } = result
    if (result.reviewerId !== reviewerId || result.pin !== pin || result.revision !== revision ||
        result.fresh !== true || result.isolated !== true || result.readOnly !== true ||
        !present(runId) || !present(externalSessionId) || runs.has(runId.trim()) ||
        sessions.has(externalSessionId.trim()) || !Array.isArray(findings)) {
      throw Error('Unverified host receipt')
    }
    sessions.add(externalSessionId.trim())
    runs.add(runId.trim())
    const ref = digest(runId.trim())
    board.seal(sessionId, findings.map(({ id, text }) => ({ id, text })), ref)
    receipts.push({ reviewerId, revision, pin, runHash: ref, sessionHash: digest(externalSessionId.trim()) })
  }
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
