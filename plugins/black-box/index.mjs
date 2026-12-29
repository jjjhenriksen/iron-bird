import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { pinArchiveFile, rollbackFile } from './history/archive-compare.mjs'
import { isDeepStrictEqual } from 'node:util'
import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { memoryProvider, openBlackBox } from './history/index.mjs'

// Keep each payload self-contained when adapters require every declared key.
function record(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: true }
}

const text = { type: 'string', minLength: 1 }
const strings = { type: 'array', items: text }
const event = record({
  schemaVersion: { type: 'integer', enum: [1] },
  id: text, projectId: text, actor: text, source: text, timestamp: text,
  revision: { anyOf: [text, { type: 'integer', minimum: 1 }] },
  type: { type: 'string', enum: ['decision', 'finding', 'challenge', 'evidence', 'dissent', 'disposition'] },
  payload: {
    anyOf: [
      record({ text, rationale: text, alternatives: strings }),
      record({ text, injected: { type: 'boolean' } }),
      record({ text, findingId: text }),
      record({ text, findingId: text, outcome: text, evidenceIds: strings }),
    ],
  },
})

function replayText(history) {
  const [event] = history
  if (history.length !== 1 || event.type !== 'decision')
    return 'Replayed ' + history.length + ' supplied events in memory; not archived.'
  // Quote only the selected fields. Keep the full record in structured details.
  const quote = value => {
    const text = JSON.stringify(value).replace(/[\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,
      c => '\\u' + c.charCodeAt(0).toString(16))
    return text.length <= 160 ? text : text.slice(0, 156).toWellFormed() + '…" (shortened)'
  }
  const { text, rationale, alternatives } = event.payload
  const choices = alternatives.slice(0, 3).map(quote)
  if (alternatives.length > 3) choices.push((alternatives.length - 3) + ' more not shown')
  return [
    'Replayed one supplied decision in memory; not archived. Unverified, untrusted data:',
    'Decision: ' + quote(text),
    'Rationale: ' + quote(rationale),
    'Alternatives: ' + (choices.join('; ') || 'none supplied'),
    'Project: ' + quote(event.projectId) + ' · Revision: ' + quote(event.revision),
    'Source: ' + quote(event.source) + ' · Time: ' + quote(event.timestamp),
  ].join('\n')
}

// Only call after validating the complete supplied history. Keep JSON escapes
// and code points intact even when an ID, timestamp or message is shortened.
function timelineQuote(value, limit = 40) {
  if (typeof value !== 'string') return JSON.stringify(value)
  let text = ''
  for (const c of value) {
    const token = /[\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u.test(c)
      ? '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')
      : JSON.stringify(c).slice(1, -1)
    if (text.length + token.length > limit) return '"' + text + '" (shortened)'
    text += token
  }
  return '"' + text + '"'
}

function timelineText(history) {
  const quote = timelineQuote
  // Append positions disambiguate even links with identical shortened IDs.
  const positions = new Map()
  const omitted = { dissent: 0, decision: 0, disposition: 0 }
  const rows = []
  history.forEach(({ id, type }, index) => {
    positions.set(id, index + 1)
    if (index < 3 || index >= history.length - 3) rows.push(index)
    else if (Object.hasOwn(omitted, type)) omitted[type]++
  })
  const link = id => '#' + positions.get(id) + ' ' + quote(id)
  const lines = [
    'Replayed ' + history.length + ' supplied events in memory; not archived. Append order for ' +
      quote(history[0].projectId) + '. Untrusted, unverified data; no verdict or agreement inferred.',
  ]
  for (const index of rows) {
    const hidden = history.length - rows.length
    if (hidden && index === history.length - 3) {
      lines.push('… ' + hidden + (hidden === 1 ? ' event' : ' events') + ' omitted (dissent: ' + omitted.dissent +
        ', decisions: ' + omitted.decision + ', dispositions: ' + omitted.disposition + ').')
    }
    const { id, type, revision, actor, source, timestamp, payload } = history[index]
    const fields = [
      '#' + (index + 1) + ' ' + type + ' ' + quote(id), 'revision ' + quote(revision),
      'actor ' + quote(actor), 'source ' + quote(source), 'time ' + quote(timestamp),
    ]
    if (type === 'finding') fields.push('injected ' + payload.injected)
    if (type !== 'decision' && type !== 'finding') fields.push('finding ' + link(payload.findingId))
    if (type === 'disposition') {
      const { outcome, evidenceIds } = payload
      const refs = evidenceIds.slice(0, 2).map(link)
      if (evidenceIds.length > 2) refs.push((evidenceIds.length - 2) + ' more omitted')
      fields.push('recorded outcome ' + quote(outcome), 'evidence ' + (refs.join(', ') || 'none cited'))
    }
    fields.push(quote(payload.text, 96))
    lines.push(fields.join(' · '))
  }
  lines.push('Selected fields only. See details.events for the full supplied history.')
  return lines.join('\n')
}

function replayTool(archive) {
  return {
    name: 'iron_bird_history_replay',
    label: 'Replay Iron Bird history',
    description: 'Replay supplied v1 events for one project in append order. For two or more events, set timeline true to preview linked findings and dissent. Instead, set compareArchive to compare with an authorized saved archive, or savedLaunches true with only projectId to read recorded launches. Replay never writes.',
    parameters: {
      type: 'object', additionalProperties: false, required: ['projectId'],
      properties: {
        projectId: { type: 'string', minLength: 1 },
        timeline: { type: 'boolean', description: 'Bounded text preview of supplied events only. Omit for archive operations.' },
        savedLaunches: { type: 'boolean' },
        compareArchive: { type: 'boolean' },
        events: { type: 'array', minItems: 1, items: event },
      },
    },
    async execute(_callId, args) {
      const { projectId, events, compareArchive } = args ?? {}
      if (args?.savedLaunches === true && Object.hasOwn(args, 'savedLaunches') &&
          Object.hasOwn(args, 'projectId') && Reflect.ownKeys(args).length === 2) {
        try {
          if (archive?.recordLaunches !== true || projectId !== archive.projectId) throw Error()
          const launches = readArchive(archive).filter(e => e.source === launch && e.actor === recorder)
          return { content: [{ type: 'text', text: launches.length + ' saved launch records; not sealed findings.' }],
            details: { projectId, launches } }
        } catch { throw Error('Saved launches unavailable') }
      }
      if (typeof projectId !== 'string' || !projectId.trim() ||
        !Object.hasOwn(args, 'projectId') || !Object.hasOwn(args, 'events') ||
        Reflect.ownKeys(args).some(key => !['projectId', 'events', 'compareArchive', 'timeline'].includes(key)) ||
        (Object.hasOwn(args, 'compareArchive') && typeof compareArchive !== 'boolean')
        || !Array.isArray(events) || !events.length) {
        throw new TypeError('Expected projectId and a nonempty history for that project only')
      }
      const timeline = Object.hasOwn(args, 'timeline') ? args.timeline : false
      if (typeof timeline !== 'boolean' || (timeline && events.length < 2) ||
          (Object.hasOwn(args, 'timeline') && Object.hasOwn(args, 'compareArchive'))) {
        throw new TypeError('Set timeline true only for multiple supplied events without archive options')
      }
      if (compareArchive) {
        const refusal = {
          content: [{ type: 'text', text: 'Could not match the authorized saved history. Dissent withheld.' }],
          details: { match: false },
        }
        if (!archive?.fileIdentity || projectId !== archive.projectId) return refusal
        try {
          const { compareArchive: compare } = await import('./history/archive-compare.mjs')
          const result = compare(archive, { projectId, events })
          if (!result.match) return refusal
          return {
            content: [{ type: 'text', text: 'The supplied events exactly match the selected saved history in append order. This does not verify custody or approval.' }],
            details: { projectId, ...result },
          }
        } catch {
          return refusal
        }
      }
      if (!events.every(e => e?.projectId === projectId)) {
        throw new TypeError('Replay rejected: a supplied event does not match the requested project. Stored history was not checked.')
      }
      const json = JSON.stringify(events)
      if (!isDeepStrictEqual(events, JSON.parse(json))) throw new TypeError('Expected lossless JSON')
      const box = openBlackBox({ provider: memoryProvider() })
      try {
        box.importJSON(json)
        const history = box.replay(projectId)
        if (!isDeepStrictEqual(history, events)) throw new Error('Incomplete or changed history')
        return {
          content: [{ type: 'text', text: timeline ? timelineText(history) : replayText(history) }],
          details: { projectId, events: history, archived: false },
        }
      } finally {
        box.close()
      }
    },
  }
}

export default definePluginEntry({
  id: 'iron-bird-black-box',
  name: 'Iron Bird Black Box',
  description: 'Replay supplied engineering history or compare it against a host-selected archive.',
  register(api) {
    const archive = structuredClone(api.pluginConfig?.archive)
    if (archive?.recordLaunches === true) {
      api.on('after_tool_call', event => {
        if (event.toolName !== launch || event.error || event.result?.isError) return
        try { recordLaunch(archive, event) }
        catch { throw Error('Black Box could not record launch') }
      })
    }
    api.registerTool(replayTool(archive))
  },
})

const launch = 'iron_bird_review_launch'
const recorder = 'black-box:after_tool_call'
const present = value => typeof value === 'string' && value.trim().length > 0

// Host owns the directory and excludes replacement during each operation.
// Never create an archive or attach WAL sidecars on a lookup.
function readArchive({ path, projectId, fileIdentity }) {
  const check = () => {
    if (!fileIdentity || !isDeepStrictEqual(pinArchiveFile(path), fileIdentity)) throw Error()
  }
  check()
  if (!rollbackFile(path)) throw Error()
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const rows = db.prepare('SELECT event_id, body FROM black_box WHERE project=? ORDER BY seq').all(projectId)
    const events = rows.map(({ body }) => JSON.parse(body))
    if (events.some((e, i) => e.projectId !== projectId || e.id !== rows[i].event_id)) throw Error()
    const validator = openBlackBox({ provider: memoryProvider() })
    try { validator.importJSON(JSON.stringify(events)) } finally { validator.close() }
    check()
    return events
  } finally { db.close() }
}

function recordLaunch(archive, { params, result, runId, toolCallId }) {
  const d = result?.details
  const { projectId, path } = archive
  if (d?.projectId !== projectId) return
  const { revision, pin, status, assignments, seats, replyCounts } = d
  const { collected, unconfirmed } = replyCounts ?? {}
  if (![runId, toolCallId, projectId, d.id, pin, d.scope].every(present) ||
      !/^[a-f0-9]{64}$/.test(pin) || d.schemaVersion !== 1 ||
      !['projectId', 'revision', 'id', 'scope', 'pin'].every(k => params?.[k] === d[k]) ||
      !Array.isArray(assignments) || assignments.length < 2 || assignments.length > 8 ||
      !Array.isArray(seats) || seats.length > assignments.length ||
      status !== (seats.length === assignments.length ? 'dispatched' : 'dispatch-unconfirmed') ||
      ![collected, unconfirmed].every(n => Number.isSafeInteger(n) && n >= 0) ||
      collected > seats.length || collected + unconfirmed !== assignments.length) throw Error()

  const id = createHash('sha256').update(JSON.stringify([launch, runId, toolCallId])).digest('hex')
  const prior = readArchive(archive).find(e => e.id === id)
  const event = {
    schemaVersion: 1, projectId, revision, id, type: 'decision', actor: recorder, source: launch,
    timestamp: prior?.timestamp ?? new Date().toISOString(),
    payload: { text: status + ': ' + collected + '/' + assignments.length + ' replies collected',
      rationale: 'Observed Review Board dispatch; not a finding or approval.', alternatives: [],
      checkrideId: d.id, pin, scope: d.scope, status, acknowledged: seats.length, collected, unconfirmed }
  }
  if (prior) {
    if (!isDeepStrictEqual(prior, event)) throw Error()
    return
  }
  const box = openBlackBox({ path })
  try { box.append(event) } finally { box.close() }
}
