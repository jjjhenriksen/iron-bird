import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { traceHazards } from './core/hazard-trace.mjs'

const text = { type: 'string', minLength: 1 }
const pin = { schemaVersion: { type: 'integer', enum: [1] }, projectId: text, id: text,
  revision: { anyOf: [text, { type: 'integer', minimum: 1 }] } }
const object = properties => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false
})
const row = object({ ...pin, kind: { type: 'string',
  enum: ['mode', 'effect', 'hazard', 'mitigation', 'evidence'] },
  text, source: text, next: { type: 'array', items: text } })

const parameters = object({ mode: object(pin), records: { type: 'array', minItems: 1, items: row } })

// Direct callers can bypass host validation. Use the same closed field lists.
function checkFields(value, schema, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw TypeError(path + ' must be an object')
  for (const key of Object.keys(value))
    if (!Object.hasOwn(schema.properties, key))
      throw TypeError('Remove ' + path + '.' + key + ': this field is not supported')
  for (const key of schema.required)
    if (!Object.hasOwn(value, key)) throw TypeError('Provide ' + path + '.' + key)
}

function checkText(value, path) {
  if (typeof value !== 'string' || !value.trim())
    throw TypeError(path + ' must be nonempty text')
}

function checkPin(value, path) {
  if (value.schemaVersion !== 1) throw TypeError(path + '.schemaVersion must be 1')
  checkText(value.projectId, path + '.projectId')
  checkText(value.id, path + '.id')
  if (typeof value.revision === 'string') checkText(value.revision, path + '.revision')
  else if (!Number.isInteger(value.revision) || value.revision < 1)
    throw TypeError(path + '.revision must be a positive integer or nonempty text')
}

const tool = {
  name: 'iron_bird_risk_inspect',
  label: 'Inspect a failure mode',
  description: 'Trace one synthetic FMEA mode to hazards and open checks. No safety verdict.',
  parameters,
  async execute(_callId, input) {
    checkFields(input, parameters, 'request')
    const { mode, records } = input
    checkFields(mode, parameters.properties.mode, 'mode')
    checkPin(mode, 'mode')
    if (!Array.isArray(records) || !records.length)
      throw TypeError('Provide records as a nonempty array')
    const sources = new Map()
    for (const [index, record] of records.entries()) {
      const path = 'records[' + index + ']'
      checkFields(record, row, path)
      checkPin(record, path)
      // Core filters foreign rows; here even an unused foreign pin invalidates the input.
      if (record.projectId !== mode.projectId || record.revision !== mode.revision)
        throw TypeError('Mixed project or revision: match ' + path + ' to mode')
      if (!row.properties.kind.enum.includes(record.kind))
        throw TypeError(path + '.kind must be one of: ' + row.properties.kind.enum.join(', '))
      checkText(record.text, path + '.text')
      checkText(record.source, path + '.source')
      if (!Array.isArray(record.next)) throw TypeError(path + '.next must be an array of IDs')
      for (const [i, target] of record.next.entries())
        checkText(target, path + '.next[' + i + ']')
      sources.set(record.id, record.source)
    }
    const trace = traceHazards(mode, records)
    const lines = trace.paths.map(path => {
      for (const step of path.chain) step.source = sources.get(step.id)
      const chain = path.chain.map(s => s.kind + ' ' + s.id + ': ' + s.text + ' (' + s.source + ')')
      if (path.missing) chain.push('Missing ' + path.missing + ': ' + (path.target ?? 'no link'))
      return path.status + ' — ' + chain.join(' → ')
    })
    const summary = 'Synthetic ' + trace.projectId + ' revision ' + trace.revision +
      ': residual risk unresolved. Review gaps and effectiveness; links are not approval.'
    return { content: [{ type: 'text', text: [summary, ...lines].join('\n') }],
      details: { ...trace, modeId: mode.id, synthetic: true, residualRisk: 'unresolved' } }
  }
}

export default definePluginEntry({
  id: 'iron-bird-risk', name: 'Iron Bird Risk', description: tool.description,
  register(api) { api.registerTool(tool) }
})
