import { isDeepStrictEqual } from 'node:util'
import { memoryProvider, openBlackBox } from './index.mjs'

// Private inputs: one synthetic finding and a complete event ID -> positive
// integer map. Never carry over source prose, filenames, dates or metadata.
export function exportIncident(box, project, finding, aliases) {
  const { events, disposition } = box.trace(project, finding)
  if (!disposition) throw Error('Missing incident disposition')
  if (!(aliases instanceof Map) || aliases.size !== events.length ||
      new Set(aliases.values()).size !== events.length) throw Error('Invalid alias map')
  function ref(key) {
    const n = aliases.get(key)
    if (!Number.isSafeInteger(n) || n < 1) throw Error('Invalid event reference')
    return 'event-' + n
  }

  const actors = new Map()
  const rows = events.map(({ id, actor, type, payload, revision }) => {
    if (revision !== events[0].revision) throw Error('Mixed incident revisions')
    if (!actors.has(actor)) actors.set(actor, 'role-' + (actors.size + 1))
    const body = { text: 'Fictional ' + type }
    if (type === 'finding') body.injected = payload.injected
    else body.findingId = ref(payload.findingId)
    if (type === 'disposition') {
      body.outcome = payload.outcome
      body.evidenceIds = payload.evidenceIds.map(ref)
    }
    return {
      schemaVersion: 1, projectId: 'fictional-case', revision: 'fictional-version',
      id: ref(id), actor: actors.get(actor), type, source: 'synthetic-replay',
      timestamp: '2000-01-01T00:00:00Z', payload: body
    }
  })

  const file = { filename: 'fictional-case.json', json: JSON.stringify(rows) }
  // Even generated names can coincide with actual identifiers.
  for (const event of events) {
    for (const key of [event.id, project, event.actor, event.source, event.revision]) {
      if (typeof key === 'string' && (file.filename.includes(key) || file.json.includes(key))) {
        throw Error('Source identifier collision')
      }
    }
  }
  return file
}

// Compare the whole candidate with a fresh projection from trusted local
// inputs. Import into an empty store so unrelated history cannot repair links.
export function replayIncident(file, box, project, finding, aliases) {
  const expected = exportIncident(box, project, finding, aliases)
  if (!isDeepStrictEqual(file, expected)) throw Error('Unexpected incident file or content')
  const replay = openBlackBox({ provider: memoryProvider() })
  try {
    replay.importJSON(expected.json)
    return replay.trace('fictional-case', 'event-' + aliases.get(finding))
  } finally {
    replay.close()
  }
}
