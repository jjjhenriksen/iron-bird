import { isDeepStrictEqual } from 'node:util'
import { sqliteProvider } from './providers.mjs'
export { memoryProvider, sqliteProvider } from './providers.mjs'

function string(value) {
  return typeof value === 'string' && value.trim() && value.isWellFormed() && !value.includes('\0')
}

function validate(event) {
  const { schemaVersion, id, projectId, revision, actor, source, timestamp, type, payload } = event
  if (schemaVersion !== 1 || ![id, projectId, actor, source, type, timestamp].every(string)
    || !(string(revision) || (Number.isSafeInteger(revision) && revision > 0))
    || !/T.*(Z|[+-]\d\d:\d\d)$/.test(timestamp) || !Number.isFinite(Date.parse(timestamp))
    || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('Invalid Black Box event')
  }
  if (type !== 'decision' || !string(payload.text) || !string(payload.rationale)
    || !Array.isArray(payload.alternatives) || !payload.alternatives.every(string)) {
    throw new TypeError('Expected a decision with alternatives and rationale')
  }
}

export function openBlackBox({ path, provider = sqliteProvider(path) } = {}) {
  const { capabilities } = provider
  if (!capabilities?.appendOnly || !capabilities.atomicBatch || !capabilities.orderedReplay) {
    throw new TypeError('Provider lacks history guarantees')
  }
  let closed = false
  function replay(projectId) {
    if (closed) throw new Error('Black Box is closed')
    if (!string(projectId)) throw new TypeError('Expected projectId')
    return provider.read(projectId).map(row => JSON.parse(row))
  }

  function appendBatch(events) {
    if (!Array.isArray(events)) throw new TypeError('Expected event array')
    if (!events.length) return 0
    const { projectId } = events[0]
    const history = replay(projectId)
    const ids = new Set(history.map(event => event.id))
    const rows = events.map(event => {
      const row = JSON.stringify(event)
      const copy = JSON.parse(row)
      if (!isDeepStrictEqual(event, copy)) throw new TypeError('Expected lossless JSON')
      validate(copy)
      if (copy.projectId !== projectId) throw new TypeError('Mixed projects')
      if (ids.has(copy.id)) throw new Error('Duplicate event: ' + copy.id)
      ids.add(copy.id)
      return row
    })
    provider.commit(projectId, history.length, rows)
    return rows.length
  }

  return {
    capabilities,
    append: event => appendBatch([event]),
    replay,
    exportJSON: projectId => JSON.stringify(replay(projectId)),
    importJSON: json => appendBatch(JSON.parse(json)),
    close() {
      if (!closed) provider.close()
      closed = true
    },
  }
}
