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
import { execFileSync } from 'node:child_process'
import { isAbsolute } from 'node:path'
import { sqliteNameLookup, sqlitePairLookup, sqliteProjectReader, sqliteProjectEditor } from './storage.mjs'

function byName(input, database, ids) {
  if (!exactFields(input, { action: true, name: true }) ||
      typeof input.name !== 'string' || !input.name || input.name !== input.name.trim())
    throw TypeError('Use only the action and the exact project name.')
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== 'string' || !id || id !== id.trim()))
    throw Error('Ask the host to configure the project list for name lookup.')
  // SQLite can create WAL sidecars even on a read-only connection.
  // Require a stable, rollback-journal database before opening SQLite.
  let rollback = false
  try {
    // Closing an unrelated fd in this process can drop SQLite's POSIX
    // locks. Use a separate process, not a worker thread. No shell or
    // caller-controlled code; the host path travels only on stdin.
    if (process.permission) throw Error('Restricted runtime')
    rollback = execFileSync(process.execPath, ['--input-type=module', '-e', `
      import { openSync, readFileSync, readSync } from 'node:fs'
      const fd = openSync(readFileSync(0, 'utf8'), 'r')
      const versions = Buffer.alloc(2)
      if (readSync(fd, versions, 0, 2, 18) === 2 &&
          versions[0] === 1 && versions[1] === 1) process.stdout.write('rollback')
    `], {
      input: database, env: {}, encoding: 'utf8', timeout: 2000,
      stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 1024
    }) === 'rollback'
  } catch { throw Error('Cannot verify the project. Ask the host to check storage.') }
  if (!rollback) throw Error('Name lookup requires a rollback-journal database. Ask the host to check storage.')
  let match
  try { match = sqliteNameLookup(database, ids)(input.name) }
  catch { throw Error('Cannot verify the project. Ask the host to check storage.') }
  if (!match) throw Error('No match. Check the current project name.')
  if (match.status === 'ambiguous')
    throw Error('Multiple matches. Which project and snapshot did you mean?')
  if (input.action === 'inspection') {
    const { projectId, snapshotId, revision } = match
    const pair = sqlitePairLookup(database, ids)(projectId, snapshotId, revision)
    // A rename, duplicate or new head during retrieval invalidates this answer.
    let current
    try { current = sqliteNameLookup(database, ids)(input.name) }
    catch { throw Error('Cannot verify the current project. Check storage.') }
    if (current?.projectId !== projectId || current.snapshotId !== snapshotId ||
        current.revision !== revision)
      throw Error('The project changed during lookup. Check the current project before asking again.')
    return inspection(input.name, match, pair)
  }
  const text = 'Opened ' + JSON.stringify(input.name) + ' read-only. Project: ' +
    JSON.stringify(match.projectId) + '. Snapshot: ' + JSON.stringify(match.snapshotId) +
    '. Version: ' + match.revision + '. No changes made.'
  return { content: [{ type: 'text', text }], details: match }
}

function inspection(name, pins, pair) {
  const quote = JSON.stringify
  const prefix = quote(name) + ', version ' + pins.revision + ': '
  if (!pair) return {
    content: [{ type: 'text', text: prefix + 'No inspection saved at this version. No earlier result used.' }],
    details: { ...pins, inspection: null }
  }
  const { criterion: c, proof: p } = pair
  const o = p.observation
  const reading = o
    ? 'Specimen ' + quote(o.specimenId) + ', ' + quote(o.dimension) + ': ' +
      o.value + ' ± ' + o.expandedUncertainty + ' ' + o.unit + ' (expanded uncertainty).'
    : 'No observation recorded.'
  const text = prefix + 'saved result: ' + p.status + '. ' + reading +
    ' Requirement ' + quote(c.id) + ': ' + quote(c.quantity) + ' ' + c.comparator +
    ' ' + c.limit + ' ' + c.unit + '; condition: ' + quote(c.condition) +
    '; method: ' + quote(c.method) + '. Recorded reason: ' + quote(p.reason) +
    '. This record does not verify that the measurement meets the requirement or grant approval.'
  return {
    content: [{ type: 'text', text }],
    details: { ...pins, inspection: {
      criterion: { id: c.id, quantity: c.quantity, comparator: c.comparator, limit: c.limit,
        unit: c.unit, condition: c.condition, method: c.method },
      proofId: p.id, status: p.status, reason: p.reason,
      observation: o ? { id: o.id, specimenId: o.specimenId, dimension: o.dimension,
        value: o.value, expandedUncertainty: o.expandedUncertainty, unit: o.unit } : null
    } }
  }
}

function saved(input, database, ids) {
  if (typeof database !== 'string' || !isAbsolute(database))
    throw Error('Ask the host to set a private project database first.')
  const { action, projectId, snapshotId, revision, name } = input
  const label = x => typeof x === 'string' && x.length && x === x.trim()
  const read = action === 'open'
  if (action === 'inspection' || (read && Object.hasOwn(input, 'name'))) return byName(input, database, ids)
  const keys = ['action', 'projectId', 'snapshotId', 'revision']
  if (!read) keys.push('name')
  if (!read && revision > 0) keys.push('editToken')
  if (!['open', 'save'].includes(action) || !label(projectId) || !label(snapshotId) ||
      !Number.isSafeInteger(revision) || revision < 0 ||
      (!read && !label(name)) || Object.keys(input).some(k => !keys.includes(k)))
    throw TypeError('Check the project, snapshot, name and version.')
  const stale = 'This version is out of date. Check the latest version and request a new edit decision. Never retry a pending change with new pins.'
  if (read) {
    const details = sqliteProjectReader(database, [projectId], { forEdit: true })(projectId, snapshotId)
    if (!details) throw Error('No match. Check the project and snapshot.')
    const row = details.manifest
    if (revision !== 0 && row.revision !== revision) throw Error(stale)
    const text = 'Opened ' + JSON.stringify(row.name) +
      ' read-only. Project: ' + JSON.stringify(projectId) + '. Snapshot: ' + JSON.stringify(snapshotId) +
      '. Version: ' + row.revision + '. No changes made. Edit token: ' + details.editToken
    return { content: [{ type: 'text', text }], details }
  }
  const db = sqliteProjectEditor(database, revision, input.editToken)
  try {
    const old = db.readProject(projectId, snapshotId)
    if (revision > 0 && (old?.manifest.projectId !== projectId || old.manifest.id !== snapshotId))
      throw Error('No match. Check the project and snapshot and request a new edit decision.')
    if (old && old.manifest.revision !== revision) throw Error(stale)
    const manifest = normalizeConfiguration('conversation', {
      ...(old?.manifest ?? { schemaVersion: 1, projectId, id: snapshotId }),
      name, revision: revision + 1
    })
    const plan = old?.responsibility
    if (plan) throw Error('This project has owners. Review their roles before a change.')
    let editToken
    try { editToken = db.write(manifest) }
    catch (e) {
      if (e.message === 'Stale revision') throw Error(stale)
      throw e
    }
    const details = { manifest, editToken }
    const row = manifest
    const text = 'Saved ' + JSON.stringify(row.name) +
      '. Project: ' + JSON.stringify(projectId) + '. Snapshot: ' + JSON.stringify(snapshotId) +
      '. Version: ' + row.revision + '. Edit token: ' + editToken
    return { content: [{ type: 'text', text }], details }
  } finally { db.close() }
}

const tool = {
  name: 'iron_bird_preview_project',
  label: 'Open, save or preview a project',
  description: 'Preview by default. To create, use save with a name, stable project and snapshot IDs and revision 0. To rename, send the original IDs, revision and editToken from the ID-based open or save that informed the decision. Never refresh pins or token for a pending edit; ask for a new decision. Use open with IDs and revision 0 for latest or an exact revision to check it. For lookup or saved inspection, use open or inspection with the exact current name alone. Never infer approval.',
  parameters: {
    type: 'object', properties: { ...properties, action: { type: 'string', enum: ['open', 'save', 'inspection'] },
      name: text, revision: { anyOf: [text, { type: 'integer', minimum: 0 }] },
      editToken: { type: 'string', pattern: '^[0-9a-f]{64}$', description: 'Original edit guard, not authority.' } },
    anyOf: [
      { required: ['projectId', 'snapshotId', 'revision'], properties: { action: { enum: ['open', 'save'] } },
        if: { required: ['action'], properties: { action: { const: 'save' }, revision: { type: 'integer', minimum: 1 } } },
        then: { required: ['editToken'] }, else: { not: { required: ['editToken'] } } },
      { required: ['action', 'name'], properties: { action: { enum: ['open', 'inspection'] } }, maxProperties: 2 }
    ],
    additionalProperties: false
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
      if (Object.hasOwn(input, 'action')) {
        const { database, projectIds } = api.pluginConfig ?? {}
        try {
          return saved(input, database, projectIds)
        } catch (error) {
          // SQLite extended result codes retain BUSY (5) or LOCKED (6) in the low byte.
          const n = error?.errcode
          if (input.action !== 'save' || error?.code !== 'ERR_SQLITE_ERROR' ||
              !Number.isSafeInteger(n) || n < 0 || n > 0x7fffffff || ![5, 6].includes(n & 255))
            throw error
          throw Error('Project storage is busy. Wait for the other operation to finish, then reopen the latest version with the same project and snapshot IDs. Compare changes before deciding whether to save again.')
        }
      }
      return tool.execute(id, input)
    } })
  }
})
