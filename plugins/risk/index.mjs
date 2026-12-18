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

const tool = {
  name: 'iron_bird_risk_inspect',
  label: 'Inspect a failure mode',
  description: 'Trace one synthetic FMEA mode to hazards and open checks. No safety verdict.',
  parameters: object({ mode: object(pin), records: { type: 'array', minItems: 1, items: row } }),
  async execute(_callId, { mode, records }) {
    const sources = new Map()
    for (const record of records) {
      // Core filters foreign rows; here even an unused foreign pin invalidates the input.
      if (record.projectId !== mode.projectId || record.revision !== mode.revision)
        throw TypeError('Mixed project or revision')
      if (typeof record.source !== 'string' || !record.source.trim())
        throw TypeError('Missing record source')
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
