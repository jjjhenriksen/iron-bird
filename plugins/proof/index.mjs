import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { inspect } from './inspection.mjs'

function record(properties, additionalProperties = false) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties }
}

const text = { type: 'string', minLength: 1 }
const number = { type: 'number' }
const revision = { anyOf: [text, { type: 'integer', minimum: 1 }] }
const envelope = { schemaVersion: { type: 'integer', enum: [1] }, id: text, projectId: text, revision }
const dependencies = { type: 'array', items: record({ id: text, revision }) }
const scope = {
  specimenId: text, designRevision: text, asBuilt: text, conditions: text, dimension: text,
  unit: { type: 'string', enum: ['mm'] }
}
const provenance = { source: text, author: text, recordedAt: text }
const contract = record({
  ...envelope, ...scope, dependencies, nominal: number, tolerance: number, rule: text, limits: text
})
// Preserve extra provenance (e.g. original units) on hosts supporting extensions.
const observation = record({ ...envelope, ...scope, ...provenance, value: number, expandedUncertainty: number }, true)
const interval = { type: 'array', items: number, minItems: 2, maxItems: 2 }
const previousResult = record({
  ...envelope, ...provenance, contractId: text, contractRevision: revision, contract, dependencies,
  status: text, reason: text, observation, unit: scope.unit, interval, allowed: interval,
  needsObservation: { type: 'boolean' }
})

const parameters = {
  type: 'object', additionalProperties: false, required: ['contract'],
  properties: {
    contract: { ...contract, description: 'Complete v1 CR-002 inspectionContract record.' },
    observation: { ...observation, description: 'Scoped measurement in mm with expanded uncertainty and provenance.' },
    previousResult: { ...previousResult, description: 'For remeasurement, supply the preceding observation-bearing Proof result.' }
  }
}

const tool = {
  name: 'iron_bird_verify_contract',
  label: 'Verify inspection contract',
  description: 'Evaluate a supplied CR-002 measurement. Omit the observation to request evidence. Never measures or certifies.',
  parameters,
  async execute(_callId, args) {
    if (!args || !Object.hasOwn(args, 'contract') ||
        Object.entries(args).some(([key, value]) => !Object.hasOwn(parameters.properties, key) ||
          !value || typeof value !== 'object' || Array.isArray(value))) {
      throw new TypeError('Expected inspection records only')
    }
    const { contract, observation, previousResult } = args
    const details = inspect(contract, observation, previousResult)
    const { status, interval, reason } = details
    if (details.schemaVersion !== 1 || details.contractId !== contract.id ||
        details.projectId !== contract.projectId || details.revision !== contract.revision ||
        !reason || !['accepted', 'rejected', 'inconclusive', 'blocked'].includes(status) ||
        (status === 'blocked' ? !details.needsObservation :
          !Array.isArray(interval) || interval.length !== 2 || !interval.every(Number.isFinite))) {
      throw new Error('Invalid Proof result')
    }
    const range = interval ? ' [' + interval.join(', ') + '] mm' : ''
    const message = status === 'blocked'
      ? 'Proof check ran. Reliance blocked: ' + reason + ' No physical measurement was made.'
      : status + range + ': ' + reason
    return { content: [{ type: 'text', text: message }], details }
  }
}

export default definePluginEntry({
  id: 'iron-bird-proof',
  name: 'Iron Bird Proof',
  description: 'Check supplied inspection evidence against a scoped contract.',
  register(api) {
    if (typeof api?.registerTool !== 'function') throw new Error('Tool registration unavailable')
    api.registerTool(tool)
  }
})
