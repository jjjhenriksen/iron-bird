import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { draftRequirement, evaluateDraft } from './core/interview-requirement.mjs'
import { verificationMatrix } from './core/verification-matrix.mjs'

function record(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
}

const text = { type: 'string', minLength: 1 }
const revision = { anyOf: [text, { type: 'integer', minimum: 1 }] }
const pin = { schemaVersion: { type: 'integer', enum: [1] }, projectId: text, id: text, revision }
const parameters = record({
  answer: record({ ...pin, words: text }),
  requirement: record({ ...pin, quantity: text, condition: text, unit: text, method: text,
    comparator: { type: 'string', enum: ['<', '<=', '>', '>='] }, limit: { type: 'number' } }),
  design: record(pin),
  evidence: { type: 'array', items: record({ ...pin, requirement: record(pin), design: record(pin),
    method: text, outcome: { type: 'string', enum: ['pass', 'fail', 'blocked', 'inconclusive'] } }) }
})

// Optional: record() already captured the required trace inputs.
parameters.properties.sample = record({ ...pin, quantity: text, unit: text, condition: text,
  value: { type: 'number' } })

const tool = {
  name: 'iron_bird_trace_requirement',
  label: 'Trace requirement evidence',
  description: 'Trace one synthetic interview requirement to supplied checks. Use [] for missing evidence. Optionally compare a sample pinned to the requirement.',
  parameters,
  async execute(_callId, { answer, requirement, design, evidence, sample }) {
    const draft = draftRequirement(answer, requirement)
    if (draft.gaps.length) throw TypeError('Incomplete requirement: ' + draft.gaps.join(', '))
    let comparison
    if (sample !== undefined) {
      if (!sample || sample.schemaVersion !== 1 || Array.isArray(sample) ||
          Object.keys(sample).some(key => !Object.hasOwn(parameters.properties.sample.properties, key)))
        throw TypeError('Invalid requirement sample')
      comparison = { value: sample.value, meetsCriterion: evaluateDraft(draft, answer, sample) }
    }
    const matrix = verificationMatrix(design, [{ ...draft, method: requirement.method }], evidence)
    const [row] = matrix.rows
    const ref = item => JSON.stringify(item.id) + '@' + JSON.stringify(item.revision)
    const checks = (items, stale = false) => items.map(item => {
      const result = ref(item) + ' ' + item.outcome
      if (!stale) return result
      return result + ' for ' + ref({ id: row.id, revision: item.requirementRevision }) +
        ' on ' + ref({ id: design.id, revision: item.designRevision })
    }).join(', ') || 'none'
    const message = 'Synthetic trace: ' + ref(row) + ' on ' + ref(design) + ': ' + row.status +
      '. Current: ' + checks(row.current) + '. Stale: ' + checks(row.stale, true) +
      (comparison ? '. Sample only (not evidence): ' + JSON.stringify(draft.quantity) +
        ' under ' + JSON.stringify(draft.condition) + ': ' + comparison.value + ' ' +
        draft.comparator + ' ' + draft.limit + ' ' + JSON.stringify(draft.unit) +
        (comparison.meetsCriterion ? ' (met)' : ' (not met)') : '') +
      '. Supplied records only; no checks run or approval granted.'
    return { content: [{ type: 'text', text: message }], details: { synthetic: true, draft, ...matrix, ...(comparison ? { comparison } : {}) } }
  }
}

export default definePluginEntry({
  id: 'iron-bird-requirements',
  name: 'Iron Bird Requirements',
  description: 'Trace a requirement to its revision-specific verification evidence.',
  register(api) { api.registerTool(tool) }
})
