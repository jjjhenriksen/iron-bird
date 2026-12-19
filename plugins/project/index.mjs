import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { normalizeConfiguration } from './core.mjs'
import { composeProject } from './compose.mjs'
import civil from './civil.json' with { type: 'json' }
import education from './education.json' with { type: 'json' }
import lifecycle from './lifecycle.json' with { type: 'json' }

const presets = { civil, education, lifecycle }
const text = { type: 'string', minLength: 1 }
const properties = {
  projectId: text, snapshotId: text,
  revision: { anyOf: [text, { type: 'integer', minimum: 1 }] },
  fileJson: { ...text, description: 'Supplied JSON file contents, never a path.' },
  fields: { type: 'object', description: 'Confirmed Core v1 project settings.' },
  confirmed: { type: 'boolean' },
  preset: { type: 'string', enum: Object.keys(presets) }
}

// JSON.parse keeps only the last duplicate key. Count object members
// outside quoted strings before trusting the surviving pins.
function fromFile(json) {
  const snapshot = normalizeConfiguration('file', json)
  const members = json.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length - 1
  let retained = 0
  JSON.parse(json, function (key, value) {
    if (value && typeof value === 'object' && !Array.isArray(value))
      retained += Object.keys(value).length
    return value
  })
  if (members !== retained) throw TypeError('Duplicate file field')
  return snapshot
}

function preview(input) {
  if (Object.keys(input).some(key => !Object.hasOwn(properties, key)))
    throw TypeError('Unexpected preview field')
  const file = Object.hasOwn(input, 'fileJson')
  if (file === Object.hasOwn(input, 'fields')) throw TypeError('Supply exactly one source')
  if (!file && (input.confirmed !== true || !input.fields || typeof input.fields !== 'object'))
    throw TypeError('Confirm conversational fields first')
  const snapshot = file
    ? fromFile(input.fileJson)
    : normalizeConfiguration('conversation', input.fields)
  const mismatches = []
  if (snapshot.projectId !== input.projectId) mismatches.push('projectId')
  if (snapshot.id !== input.snapshotId) mismatches.push('snapshotId')
  if (snapshot.revision !== input.revision) mismatches.push('revision')
  if (mismatches.length)
    throw TypeError('Project pin mismatch: check ' + mismatches.join(', ') + ' against the source.')
  const preset = input.preset === undefined ? 'lifecycle' : input.preset
  if (typeof preset !== 'string' || !Object.hasOwn(presets, preset)) throw TypeError('Unknown preset')
  const { defaults } = composeProject({ previewOnly: true }, presets[preset])
  return { snapshot: structuredClone(snapshot), preset, defaults }
}

const tool = {
  name: 'iron_bird_preview_project',
  label: 'Preview project',
  description: 'Preview supplied file contents or confirmed fields at exact project and snapshot pins. No writes.',
  parameters: {
    type: 'object', properties, required: ['projectId', 'snapshotId', 'revision'], additionalProperties: false
  },
  async execute(_id, input) {
    const details = preview(input)
    const { projectId, id, revision, name } = details.snapshot
    const summary = JSON.stringify({ projectId, id, revision, name, preset: details.preset })
    const message = 'Preview only. Check supplied pins and suggested defaults; nothing saved or approved. ' + summary
    return { content: [{ type: 'text', text: message }], details }
  }
}

export default definePluginEntry({
  id: 'iron-bird-project', name: 'Iron Bird Project', description: tool.description,
  register(api) { api.registerTool(tool) }
})
