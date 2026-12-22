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

function replayTool(archive) {
  return {
    name: 'iron_bird_history_replay',
    label: 'Replay Iron Bird history',
    description: 'Replay supplied v1 events for one project in append order. Set compareArchive to compare with an authorized saved archive instead. Never writes history.',
    parameters: {
      type: 'object', additionalProperties: false, required: ['projectId', 'events'],
      properties: {
        projectId: { type: 'string', minLength: 1 },
        compareArchive: { type: 'boolean' },
        events: { type: 'array', minItems: 1, items: event },
      },
    },
    async execute(_callId, args) {
      const { projectId, events, compareArchive } = args ?? {}
      if (typeof projectId !== 'string' || !projectId.trim() ||
        !Object.hasOwn(args, 'projectId') || !Object.hasOwn(args, 'events') ||
        Reflect.ownKeys(args).some(key => !['projectId', 'events', 'compareArchive'].includes(key)) ||
        (Object.hasOwn(args, 'compareArchive') && typeof compareArchive !== 'boolean')
        || !Array.isArray(events) || !events.length) {
        throw new TypeError('Expected projectId and a nonempty history for that project only')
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
          content: [{ type: 'text', text: 'Replayed ' + history.length + ' supplied events in memory; not archived.' }],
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
    const archive = api.pluginConfig?.archive
    api.registerTool(replayTool(archive && {
      path: archive.path, projectId: archive.projectId,
      fileIdentity: archive.fileIdentity && { ...archive.fileIdentity },
    }))
  },
})
