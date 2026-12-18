import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { envelope, invalidate, nonblank } from './records.mjs'

const text = { type: 'string', minLength: 1 }
const revision = { anyOf: [text, { type: 'integer', minimum: 1 }] }
const kinds = ['requirement', 'test', 'approval']
const object = properties => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false
})
const pin = { id: text, revision }
const parameters = object({
  projectId: text, component: object(pin), nextRevision: revision,
  records: { type: 'array', items: object({
    projectId: text, ...pin, kind: { enum: kinds }, status: text, reason: text,
    dependencies: { type: 'array', items: object(pin) }
  }) }
})

function preview({ projectId, component, nextRevision, records }) {
  envelope(projectId, component.id, component.revision)
  if (Object.hasOwn(component, 'projectId') && component.projectId !== projectId) throw TypeError('Component scope')
  const change = envelope(projectId, component.id, nextRevision)
  if (nextRevision === component.revision || !Array.isArray(records)) throw TypeError('Expected a delta and records')
  const pins = new Map([[component.id, component.revision]])
  for (const row of records) {
    envelope(row.projectId, row.id, row.revision)
    if (row.projectId !== projectId || pins.has(row.id) || !kinds.includes(row.kind) ||
        !nonblank(row.status) || !nonblank(row.reason) || !Array.isArray(row.dependencies))
      throw TypeError('Invalid or ambiguous record')
    pins.set(row.id, row.revision)
  }

  const dependents = new Map()
  for (const row of records) {
    for (const dep of row.dependencies) {
      envelope(projectId, dep.id, dep.revision)
      if ((Object.hasOwn(dep, 'projectId') && dep.projectId !== projectId) ||
          (pins.has(dep.id) && pins.get(dep.id) !== dep.revision)) throw TypeError('Dependency pin mismatch')
      if (!dependents.has(dep.id)) dependents.set(dep.id, [])
      dependents.get(dep.id).push(row.id)
    }
  }

  // Proof handles direct changes. Follow their dependents without inventing revisions.
  const direct = invalidate(records, [change])
  const causes = new Map()
  const queue = []
  direct.forEach((row, i) => {
    // Already-stale records are returned by identity, even on a changed pin.
    if (row !== records[i] || (row.status === 'stale' && row.dependencies.some(d => d.id === component.id))) {
      causes.set(row.id, component.id)
      queue.push(row.id)
    }
  })
  for (const id of queue) {
    for (const child of dependents.get(id) ?? []) {
      if (causes.has(child)) continue
      causes.set(child, id)
      queue.push(child)
    }
  }
  const affected = [], unchanged = []
  for (const { kind, id, revision, status, reason } of direct) {
    const prior = causes.get(id)
    if (prior === undefined) unchanged.push({ kind, id, revision, status, reason })
    else affected.push({ kind, id, revision, status: 'stale',
      reason: prior === component.id ? 'Dependency changed: ' + prior : 'Stale dependency: ' + prior })
  }
  return { projectId, component, nextRevision, affected, unchanged }
}

const tool = {
  name: 'iron_bird_preview_change_impact', label: 'Preview change impact',
  description: 'Preview a synthetic component revision against supplied dependencies. Read only.',
  parameters,
  async execute(_id, input) {
    const details = preview(structuredClone(input))
    const { affected, unchanged, ...scope } = details
    const lines = [
      'Synthetic preview: ' + affected.length + ' affected. Supplied links only; no approval or rerun.',
      'Scope: ' + JSON.stringify(scope),
      ...affected.map(row => 'Affected: ' + JSON.stringify(row)),
      ...unchanged.map(row => 'Unchanged: ' + JSON.stringify(row)),
      'Next: inspect the affected links and request rechecks before relying on prior results.'
    ]
    return { details, content: [{ type: 'text', text: lines.join('\n') }] }
  }
}

export default definePluginEntry({
  id: 'iron-bird-change-impact', name: 'Iron Bird Change Impact', description: tool.description,
  register(api) { api.registerTool(tool) }
})
