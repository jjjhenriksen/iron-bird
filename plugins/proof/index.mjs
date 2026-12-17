import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { inspect } from './inspection.mjs'

const parameters = {
  type: 'object', additionalProperties: false, required: ['contract'],
  properties: {
    contract: { type: 'object', description: 'Complete v1 CR-002 inspectionContract record.' },
    observation: { type: 'object', description: 'Scoped measurement in mm with expanded uncertainty and provenance.' },
    previousResult: { type: 'object', description: 'For remeasurement, supply the preceding Proof result.' }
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
    return { content: [{ type: 'text', text: status + range + ': ' + reason }], details }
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
