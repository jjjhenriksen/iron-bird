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

const tool = {
  name: 'iron_bird_history_replay',
  label: 'Replay Iron Bird history',
  description: 'Replay supplied v1 events for one project in append order. Does not archive or verify them.',
  parameters: {
    type: 'object', additionalProperties: false, required: ['projectId', 'events'],
    properties: {
      projectId: { type: 'string', minLength: 1 },
      events: { type: 'array', minItems: 1, items: event },
    },
  },
  async execute(_callId, args) {
    const { projectId, events } = args ?? {}
    if (typeof projectId !== 'string' || !projectId.trim() || Object.keys(args).length !== 2
      || !Array.isArray(events) || !events.length) {
      throw new TypeError('Expected projectId and a nonempty history for that project only')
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
        content: [{ type: 'text', text: 'Replayed ' + history.length + ' supplied events in memory; not archived.' }],
        details: { projectId, events: history, archived: false },
      }
    } finally {
      box.close()
    }
  },
}

export default definePluginEntry({
  id: 'iron-bird-black-box',
  name: 'Iron Bird Black Box',
  description: 'Reconstruct supplied engineering history without persistent storage.',
  register(api) { api.registerTool(tool) },
})
