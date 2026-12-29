import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { causeSheet } from '../../integration/cause-sheet.mjs'
import { openDesigns } from '../../packages/core/design-fork.mjs'
import { quarantineRegister } from '../../packages/core/quarantine.mjs'
import { investigateBaseline } from './baseline.mjs'
import { assessCohort } from './effectiveness.mjs'

const record = { type: 'object' }
const rows = { type: 'array', items: record }
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function operation(name, label, description, fields, inspect, describe) {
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
        if (schema.type === 'array' ? !Array.isArray(value) || !value.every(isRecord) : !isRecord(value))
          throw TypeError('Invalid field: ' + key)
      }
      const details = inspect(input)
      const text = describe ? describe(details) : 'Synthetic ' + label + ': ' + details.status +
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

const text = { type: 'string' }
const revision = { anyOf: [text, { type: 'integer', minimum: 1 }] }
const object = properties => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false
})
const pair = items => ({ type: 'array', minItems: 2, maxItems: 2, items })
const identity = { projectId: text, id: text, revision }
const envelope = { ...identity, schemaVersion: { type: 'integer', const: 1 } }
const fields = {
  test: object({ ...envelope, synthetic: { type: 'boolean', const: true }, statement: text, scope: text }),
  accounts: pair(object({ ...envelope, claimId: text, claimRevision: revision,
    status: { type: 'string', enum: ['sufficient', 'contradicted'] },
    author: text, source: text, result: text, hypothesis: text, prediction: text })),
  check: object({ observation: text, owner: text }),
  pins: object({ ...identity, sources: pair(object({ id: text, revision })) })
}

// Direct SDK calls can bypass schema checks. Refuse extra fields (including
// verdicts) even inside records; Core checks values and exact revision types.
function exact(row, schema) {
  if (!isRecord(row) || Object.keys(row).length !== schema.required.length ||
      !schema.required.every(key => Object.hasOwn(row, key)))
    throw TypeError('Expected only declared worksheet fields')
}

function compare(input) {
  const { test, accounts, check, pins } = input
  exact(test, fields.test)
  exact(check, fields.check)
  exact(pins, fields.pins)
  if (accounts.length !== 2 || !Array.isArray(pins.sources) || pins.sources.length !== 2)
    throw TypeError('Expected two accounts and two source pins')
  for (const row of accounts) exact(row, fields.accounts.items)
  for (const pin of pins.sources) exact(pin, fields.pins.properties.sources.items)
  if (pins.sources[0].id === pins.sources[1].id) throw TypeError('Duplicate source pin')
  const sources = new Map(pins.sources.map(pin => [pin.id, pin.revision]))
  return causeSheet(input, { ...pins, sources })
}

function describeSheet({ test, accounts, status, nextCheck }) {
  return [
    'Synthetic test: ' + status + '. Neither explanation is established. No release or disposition.',
    test.projectId + ' / ' + test.id + ' revision ' + JSON.stringify(test.revision) + ': ' + test.statement,
    'Scope: ' + test.scope,
    ...accounts.map(row => [
      row.id + ' revision ' + JSON.stringify(row.revision) + ' — ' + row.author + ', ' + row.source,
      'Reported (' + row.status + '): ' + row.result,
      'Hypothesis: ' + row.hypothesis, 'Prediction: ' + row.prediction
    ].join('\n')),
    'Proposed observation (' + nextCheck.execution + ') — ' + nextCheck.owner + ': ' + nextCheck.observation
  ].join('\n\n')
}

const comparison = operation('iron_bird_field_cause_sheet', 'rival explanations',
  'Compare opposing synthetic accounts. Supply independent test and source pins, not copied from accounts. Propose an observation without running it.',
  fields, compare, describeSheet)

// Gateway maps the cross-package ToolInputError name to an input failure.
// Keep native TypeError semantics for direct callers. Never forward raw data.
class WorksheetInputError extends TypeError {
  name = 'ToolInputError'
  status = 400
}

const worksheet = {
  ...comparison,
  async execute(id, input) {
    try {
      return await comparison.execute(id, input)
    } catch (error) {
      if (!(error instanceof TypeError)) throw error
      const detail = error.message === 'Duplicate source pin' ? 'Duplicate source pin. ' : ''
      throw new WorksheetInputError('Worksheet blocked. ' + detail +
        'Check the original synthetic test, two opposing accounts and independent source pins. ' +
        'Do not copy pins from the accounts. No check was run or verdict issued.')
    }
  }
}

export default definePluginEntry({
  id: 'iron-bird-field-investigation', name: 'Iron Bird Field Investigation',
  description: 'Review synthetic incidents, rival explanations and corrective-action evidence without releasing units.',
  register(api) {
    api.registerTool(baseline)
    api.registerTool(cohort)
    api.registerTool(worksheet)
  }
})
