import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { openDesigns } from '../../packages/core/design-fork.mjs'
import { quarantineRegister } from '../../packages/core/quarantine.mjs'
import { investigateBaseline } from './baseline.mjs'
import { assessCohort } from './effectiveness.mjs'

const record = { type: 'object' }
const rows = { type: 'array', items: record }
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function operation(name, label, description, fields, inspect) {
  const properties = { synthetic: { type: 'boolean', const: true }, ...fields }
  const required = Object.keys(properties)
  return {
    name, label, description,
    parameters: { type: 'object', properties, required, additionalProperties: false },
    async execute(_id, input) {
      if (!isRecord(input) || input.synthetic !== true || Object.keys(input).length !== required.length ||
          !required.every(key => Object.hasOwn(input, key)))
        throw TypeError('Expected only the declared synthetic fields')
      for (const [key, schema] of Object.entries(fields)) {
        const value = input[key]
        if (schema === rows ? !Array.isArray(value) || !value.every(isRecord) : !isRecord(value))
          throw TypeError('Invalid field: ' + key)
      }
      const details = inspect(input)
      const text = 'Synthetic ' + label + ': ' + details.status +
        '. Review the pinned records. No release or disposition.\n' + JSON.stringify(details)
      return { content: [{ type: 'text', text }], details }
    }
  }
}

const baseline = operation('iron_bird_field_baseline', 'incident baseline',
  'Compare design snapshots and installation history at query {slot,at,serial,approved}.',
  { designs: rows, history: rows, query: record },
  ({ designs, history, query }) => investigateBaseline(openDesigns(designs), history, query))

const observationFields = new Set(['serial', 'id', 'action', 'builtAt', 'observedAt', 'criterion', 'outcome'])

const cohort = operation('iron_bird_field_cohort', 'corrective action',
  'Compare observations against an all-pass criterion for later serials after a synthetic failure.',
  { design: record, critical: rows, assignments: rows, failure: record, action: record,
    criterion: record, observations: rows },
  ({ design, critical, assignments, failure, action, criterion, observations }) => {
    for (const observation of observations) {
      const extra = Object.keys(observation).find(key => !observationFields.has(key))
      if (extra !== undefined) throw TypeError('Unexpected cohort observation field: ' + extra)
    }
    const register = quarantineRegister(design, critical, assignments, {})
    register.fail(failure.serial, failure.id, failure.characteristic)
    return assessCohort(register, action, criterion, observations)
  })

export default definePluginEntry({
  id: 'iron-bird-field-investigation', name: 'Iron Bird Field Investigation',
  description: 'Review synthetic incident and corrective-action evidence without releasing units.',
  register(api) {
    api.registerTool(baseline)
    api.registerTool(cohort)
  }
})
