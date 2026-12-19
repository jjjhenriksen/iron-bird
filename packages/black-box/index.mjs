import { isDeepStrictEqual } from 'node:util'
import { sqliteProvider } from './providers.mjs'
export { memoryProvider, sqliteProvider } from './providers.mjs'

function string(value) {
  return typeof value === 'string' && value.trim() && value.isWellFormed() && !value.includes('\0')
}

function validTimestamp(value) {
  // Date.parse normalizes February 30. Check the local date before applying the offset.
  const match = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value)
  if (!match || !Number.isFinite(Date.parse(value))) return false
  return new Date(match[1] + 'T00:00:00Z').toISOString().slice(0, 10) === match[1]
}

function validate(event, prior) {
  const { schemaVersion, id, projectId, revision, actor, source, timestamp, type, payload } = event
  if (schemaVersion !== 1 || ![id, projectId, actor, source, type, timestamp].every(string)
    || !(string(revision) || (Number.isSafeInteger(revision) && revision > 0))
    || !validTimestamp(timestamp)
    || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('Invalid Black Box event')
  }
  if (!string(payload.text)) throw new TypeError('Missing text')
  if (type === 'decision') {
    if (!string(payload.rationale) || !Array.isArray(payload.alternatives)
      || !payload.alternatives.every(string)) throw new TypeError('Invalid decision')
    return
  }
  if (type === 'finding') {
    if (typeof payload.injected !== 'boolean') throw new TypeError('Specify injection status')
    return
  }
  const { findingId, outcome, evidenceIds } = payload
  if (!['challenge', 'evidence', 'dissent', 'disposition'].includes(type)
    || prior.get(findingId)?.type !== 'finding') throw new TypeError('Invalid finding link')
  if (type === 'disposition') {
    if (!['upheld', 'overturned', 'unknown', 'inconclusive', 'disputed', 'stale',
      'blocked', 'conditionally accepted'].includes(outcome)
      || !Array.isArray(evidenceIds)
      || (!evidenceIds.length && ['upheld', 'overturned'].includes(outcome))
      || !evidenceIds.every(key => prior.get(key)?.type === 'evidence'
        && prior.get(key).payload.findingId === findingId)) {
      throw new TypeError('Invalid disposition or evidence links')
    }
  }
}

function reconstruct(events, findingId) {
  const finding = events.find(e => e.type === 'finding' && e.id === findingId)
  if (!finding) throw new RangeError('Unknown finding')
  const linked = events.filter(e => ['challenge', 'dissent', 'evidence', 'disposition'].includes(e.type)
    && e.payload.findingId === findingId)
  const disposition = linked.findLast(e => e.type === 'disposition') ?? null
  return { finding, events: [finding, ...linked], disposition,
    rationale: disposition?.payload.text ?? null,
    evidence: linked.filter(e => e.type === 'evidence' && disposition?.payload.evidenceIds.includes(e.id)) }
}

function reviewerMetrics(events) {
  const latest = new Map()
  const reviewers = new Map()
  for (const e of events) {
    if (e.type === 'disposition') latest.set(e.payload.findingId, e.payload.outcome)
  }
  for (const { actor, type, payload, id } of events) {
    if (type !== 'finding' || payload.injected) continue
    const stats = reviewers.get(actor) ?? { reviewer: actor, findings: 0, upheld: 0, overturned: 0, unresolved: 0 }
    stats.findings++
    const result = latest.get(id)
    if (result === 'upheld' || result === 'overturned') stats[result]++
    else stats.unresolved++
    reviewers.set(actor, stats)
  }
  return [...reviewers.values()]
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

  function appendBatch(events, retry = false) {
    if (!Array.isArray(events)) throw new TypeError('Expected event array')
    if (!events.length) return 0
    const { projectId } = events[0]
    const history = replay(projectId)
    const ids = new Map(history.map(event => [event.id, event]))
    const rows = []
    for (const event of events) {
      const row = JSON.stringify(event)
      const copy = JSON.parse(row)
      if (!isDeepStrictEqual(event, copy)) throw new TypeError('Expected lossless JSON')
      validate(copy, ids)
      if (copy.projectId !== projectId) throw new TypeError('Mixed projects')
      if (ids.has(copy.id)) {
        if (retry && isDeepStrictEqual(ids.get(copy.id), copy)) continue
        throw new Error('Duplicate event: ' + copy.id)
      }
      ids.set(copy.id, copy)
      rows.push(row)
    }
    if (rows.length) provider.commit(projectId, history.length, rows)
    return rows.length
  }

  return {
    capabilities,
    append: event => appendBatch([event]),
    replay,
    trace: (project, id) => reconstruct(replay(project), id),
    metrics: project => reviewerMetrics(replay(project)),
    exportJSON: projectId => JSON.stringify(replay(projectId)),
    importJSON: json => appendBatch(JSON.parse(json)),
    importOnceJSON: json => appendBatch(JSON.parse(json), true),
    close() {
      if (!closed) provider.close()
      closed = true
    },
  }
}
export { eligibleForPromotion } from './promotion.mjs'

// Compare the synthetic flight correction tail with separately supplied pins.
// This checks build provenance only, not outputs, authorization or real identities.
export function replayBuildProvenance(trace, original, pins) {
  const result = status => ({ mode: 'synthetic', authenticated: false, status })
  const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
  const id = value => string(value) && value === value.trim()
  const rows = trace?.events
  if (!Array.isArray(rows) || !id(original?.buildId) || !digest(original.sha256) ||
      !digest(pins?.sha256) || ![pins.projectId, pins.directionId, pins.buildId,
        pins.runId, pins.implementer, pins.runner].every(id)) return result('missing')

  const { projectId, directionId, buildId, runId, implementer, runner, sha256 } = pins
  const finding = trace.finding
  if (original.projectId !== projectId || original.revision !== 1 ||
      finding?.projectId !== projectId || finding.revision !== 1 ||
      finding.type !== 'finding' || finding.id !== 'duration' ||
      new Set([directionId, buildId, runId]).size !== 3 || implementer === runner)
    return result('mismatch')

  const build = rows.at(-2)
  const run = rows.at(-1)
  if (!rows.some(row => row?.id === buildId) || !rows.some(row => row?.id === runId) ||
      !build?.payload?.record?.implementation?.sha256 || !run?.payload?.record?.implementation?.sha256)
    return result('missing')
  const matches = (row, key, actor) => row.type === 'evidence' && row.id === key &&
    row.actor === actor && row.projectId === projectId && row.revision === 2 &&
    row.payload.findingId === finding.id
  const b = build.payload.record
  const r = run.payload.record
  if (!matches(build, buildId, implementer) || !matches(run, runId, runner) ||
      b.projectId !== projectId || b.directionId !== directionId || b.runId !== buildId ||
      b.implementer !== implementer || r.buildId !== buildId || r.runId !== runId ||
      r.runner !== runner || !isDeepStrictEqual(b.implementation, r.implementation) ||
      b.implementation.id !== 'flight-implementation' || b.implementation.revision !== 2 ||
      !digest(b.implementation.sha256)) return result('mismatch')
  if (original.buildId === buildId || original.sha256 === b.implementation.sha256)
    return result('reused')
  return result(b.implementation.sha256 === sha256 ? 'evidenced' : 'mismatch')
}
