import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { envelope, nonblank } from './records.mjs'
import { instant } from './inspection.mjs'

const text = { type: 'string', minLength: 1 }
const kinds = ['experiment', 'simulation', 'supervised-test']
const scope = {
  projectId: text, planId: text, revision: { anyOf: [text, { type: 'integer', minimum: 1 }] },
  kind: { type: 'string', enum: kinds }, specimen: text, conditions: text, runId: text
}
const record = properties => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false
})
const plan = record({ ...scope, hold: { enum: ['held', 'cleared'] } })
const observation = record({ ...scope, author: text, source: text, recordedAt: text, reading: text })

function check(row, schema) {
  if (!row || typeof row !== 'object' || Array.isArray(row) ||
      Object.keys(row).length !== schema.required.length ||
      !schema.required.every(key => Object.hasOwn(row, key) && (key === 'revision' || nonblank(row[key]))))
    throw TypeError('Expected a complete Test Stand record')
  envelope(row.projectId, row.planId, row.revision)
  if (!kinds.includes(row.kind)) throw TypeError('Unknown plan kind')
}

function reconcile({ plan: p, observation: o }) {
  check(p, plan)
  const report = (status, reason) => ({ synthetic: true, plan: p, status, reason })
  if (p.hold !== 'cleared')
    return report('not-run', 'Hold not cleared. Ask the plan owner to review the hold.')
  if (!o) return report('not-run', 'No run supplied. Request the recorded observation.')
  check(o, observation)
  if (!Object.keys(scope).every(key => o[key] === p[key]) || !Number.isFinite(instant(o.recordedAt)))
    throw TypeError('Check run scope and timestamp with offset')
  return { ...report('recorded', 'Inspect the source before assessing the reading.'), observation: o }
}

const tool = {
  name: 'iron_bird_reconcile_run', label: 'Reconcile recorded run',
  description: 'Compare a synthetic plan with a supplied observation. Never executes a test.',
  parameters: { type: 'object', properties: { plan, observation }, required: ['plan'], additionalProperties: false },
  async execute(_id, input) {
    const details = reconcile(structuredClone(input))
    const lines = ['Synthetic: ' + details.status + '. No execution, authorization or pass verdict.',
      'Plan: ' + JSON.stringify(details.plan)]
    if (details.observation) lines.push('Observation: ' + JSON.stringify(details.observation))
    lines.push(details.reason)
    return { details, content: [{ type: 'text', text: lines.join('\n') }] }
  }
}

export default definePluginEntry({
  id: 'iron-bird-test-stand', name: 'Iron Bird Test Stand', description: tool.description,
  register(api) { api.registerTool(tool) }
})
