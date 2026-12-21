import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { normalizeConfiguration } from './core.mjs'
import { composeProject } from './compose.mjs'
import civil from './civil.json' with { type: 'json' }
import education from './education.json' with { type: 'json' }
import lifecycle from './lifecycle.json' with { type: 'json' }

const presets = { civil, education, lifecycle }
const text = { type: 'string', minLength: 1 }
const assignment = { assemblyId: text, owner: text }
const pins = {
  projectId: text, snapshotId: text,
  revision: { anyOf: [text, { type: 'integer', minimum: 1 }] },
}
const plan = {
  ...pins, scope: text,
  assemblies: {
    type: 'array', minItems: 1,
    items: { type: 'object', properties: assignment, required: Object.keys(assignment), additionalProperties: false }
  }
}
const properties = {
  ...pins,
  responsibility: { type: 'object', properties: plan, required: Object.keys(plan), additionalProperties: false },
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

function exactFields(value, schema) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === Object.keys(schema).length &&
    Object.keys(schema).every(key => Object.hasOwn(value, key))
}

function checkResponsibility(value, snapshot) {
  if (!exactFields(value, plan) || value.projectId !== snapshot.projectId ||
      value.snapshotId !== snapshot.id || value.revision !== snapshot.revision)
    throw TypeError('Check responsibility fields and project, snapshot and revision pins.')
  const valid = label => typeof label === 'string' && label.length && label === label.trim()
  if (!valid(value.scope) || !Array.isArray(value.assemblies) || !value.assemblies.length)
    throw TypeError('Supply a scope and at least one assembly.')
  const ids = new Set()
  for (const row of value.assemblies) {
    if (!exactFields(row, assignment) || !valid(row.assemblyId) || !valid(row.owner))
      throw TypeError('Supply an assembly ID and owner without surrounding whitespace.')
    if (ids.has(row.assemblyId)) throw TypeError('Duplicate assembly ID. Check ownership.')
    ids.add(row.assemblyId)
  }
  return structuredClone(value)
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
  const result = { snapshot: structuredClone(snapshot), preset, defaults }
  if (Object.hasOwn(input, 'responsibility'))
    result.responsibility = checkResponsibility(input.responsibility, snapshot)
  return result
}

// Only the host picks the file. Never take a path from chat.
import { isAbsolute } from 'node:path'
import { sqliteStore } from './storage.mjs'

function saved(input, database) {
  if (typeof database !== 'string' || !isAbsolute(database))
    throw Error('Ask the host to set a private project database first.')
  const { action, projectId, snapshotId, revision, name } = input
  const label = x => typeof x === 'string' && x.length && x === x.trim()
  const read = action === 'open'
  const keys = ['action', 'projectId', 'snapshotId', 'revision']
  if (!read) keys.push('name')
  if (!['open', 'save'].includes(action) || !label(projectId) || !label(snapshotId) ||
      !Number.isSafeInteger(revision) || revision < 0 ||
      (!read && !label(name)) || Object.keys(input).some(k => !keys.includes(k)))
    throw TypeError('Check the project, snapshot, name and version.')
  const db = sqliteStore(database)
  try {
    const old = db.readProject(projectId, snapshotId)
    if (!old && (read || revision !== 0))
      throw Error('No match. Check the project and snapshot.')
    const stale = 'This version is out of date. Open the latest version first.'
    if (old && !(read && revision === 0) && old.manifest.revision !== revision) throw Error(stale)
    let details = old
    if (!read) {
      const manifest = normalizeConfiguration('conversation', {
        ...(old?.manifest ?? { schemaVersion: 1, projectId, id: snapshotId }),
        name, revision: revision + 1
      })
      const plan = old?.responsibility
      if (plan) throw Error('This project has owners. Review their roles before a change.')
      try { db.write(manifest, revision) }
      catch (e) {
        if (e.message === 'Stale revision') throw Error(stale)
        throw e
      }
      details = { manifest }
    }
    const row = details.manifest
    const text = (read ? 'Opened ' : 'Saved ') + JSON.stringify(row.name) +
      '. Project: ' + JSON.stringify(projectId) + '. Snapshot: ' + JSON.stringify(snapshotId) +
      '. Version: ' + row.revision + '.'
    return { content: [{ type: 'text', text }], details }
  } finally { db.close() }
}

const tool = {
  name: 'iron_bird_preview_project',
  label: 'Open, save or preview a project',
  description: 'Preview by default. To save a new project, use action save, a name, stable project and snapshot IDs and revision 0. To rename, use its current revision. To open, use action open and the saved IDs with revision 0 for latest or a saved version to check it. Never guess a change.',
  parameters: {
    type: 'object', properties: { ...properties, action: { type: 'string', enum: ['open', 'save'] }, name: text, revision: { anyOf: [text, { type: 'integer', minimum: 0 }] } }, required: ['projectId', 'snapshotId', 'revision'], additionalProperties: false
  },
  async execute(_id, input) {
    const details = preview(input)
    const { projectId, id, revision, name } = details.snapshot
    const summary = JSON.stringify({ projectId, id, revision, name, preset: details.preset })
    const owners = details.responsibility
      ? ' Check caller-supplied scope and owners (not verified authority): ' + JSON.stringify(details.responsibility)
      : ''
    const message = 'Preview only. Check supplied pins and suggested defaults; nothing saved or approved. ' + summary + owners
    return { content: [{ type: 'text', text: message }], details }
  }
}

export default definePluginEntry({
  id: 'iron-bird-project', name: 'Iron Bird Project', description: tool.description,
  register(api) {
    api.registerTool({ ...tool, async execute(id, input) {
      if (Object.hasOwn(input, 'action')) return saved(input, api.pluginConfig?.database)
      return tool.execute(id, input)
    } })
  }
})
