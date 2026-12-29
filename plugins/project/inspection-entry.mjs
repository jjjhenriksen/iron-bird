import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import base from './index.mjs'
import { sqliteProjectEditor } from './storage.mjs'
import { bindInspection } from './inspection-binding.mjs'
import { inspectionContract } from './inspection.mjs'

const text = { type: 'string', minLength: 1 }
const version = { type: 'integer', minimum: 1 }
const scopeKeys = ['specimenId', 'designRevision', 'asBuilt', 'conditions', 'dimension']
const labels = keys => Object.fromEntries(keys.map(key => [key, text]))
const observationSchema = {
  type: 'object', additionalProperties: false,
  properties: {
    ...labels(['id', ...scopeKeys, 'source', 'author', 'recordedAt']),
    unit: { const: 'mm', type: 'string' }, value: { type: 'number' },
    expandedUncertainty: { type: 'number', minimum: 0 }
  }
}
observationSchema.required = Object.keys(observationSchema.properties)
const requestFields = {
  action: { const: 'recordInspection', type: 'string' }, name: text,
  expectedRevision: version, criterionId: { const: 'CR-002', type: 'string' },
  observation: observationSchema
}
const exact = (row, keys) => row && typeof row === 'object' && !Array.isArray(row) &&
  Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key))
const label = x => typeof x === 'string' && x.length > 0 && x.trim() === x
const stale = () => Error('This version is out of date. Check the latest version and request a new inspection decision.')
const unbound = () => Error('Cannot match the original inspection store and snapshot. Ask the host to check the target and request a new inspection decision. Never refresh a pending inspection.')

async function record(tool, id, input, config) {
  const { name, expectedRevision, criterionId, observation } = input
  if (!exact(input, Object.keys(requestFields)) || !label(name) || criterionId !== 'CR-002' ||
      !Number.isSafeInteger(expectedRevision) || expectedRevision < 1 ||
      !exact(observation, observationSchema.required))
    throw TypeError('Check the inspection request fields.')
  const trusted = config?.inspectionBinding
  if (!trusted) throw Error('Ask the host to configure a trusted inspection binding and request a new inspection decision.')
  // Name lookup checks the current pins. It must never choose a replacement token.
  const { editToken } = trusted
  if (typeof editToken !== 'string' || !/^[0-9a-f]{64}$/.test(editToken)) throw unbound()
  const opened = await tool.execute(id, { action: 'open', name })
  const { projectId, snapshotId, revision } = opened.details
  if (expectedRevision !== revision) throw stale()
  if (trusted.projectId !== projectId || trusted.snapshotId !== snapshotId ||
      trusted.expectedRevision !== revision)
    throw Error('No trusted inspection binding for the current project version. Request a new inspection decision.')
  const next = revision + 1
  if (!Number.isSafeInteger(next)) throw stale()
  // Resolve both records from configuration, not from the chat observation.
  let pair
  try {
    const contract = inspectionContract(projectId, next, trusted.scope)
    const criterion = { ...trusted.criterion, schemaVersion: 1, projectId, id: criterionId, revision: next }
    pair = bindInspection({ criterion, expectedContract: contract, contract,
      observation: { ...observation, method: criterion.method, schemaVersion: 1, projectId, revision: next } })
  } catch {
    throw Error('Cannot bind the inspection to the trusted criterion and scope.')
  }
  const store = sqliteProjectEditor(config.database, revision, editToken)
  try {
    const current = store.readProject(projectId, snapshotId)
    if (current?.manifest.revision !== revision || current.manifest.name !== name ||
        current.manifest.projectId !== projectId || current.manifest.id !== snapshotId) throw stale()
    if (current.responsibility) throw Error('This project has owners. Review their roles before a change.')
    try { store.write({ ...current.manifest, revision: next }, pair) }
    catch (error) {
      if (error.message === 'Stale revision') throw stale()
      if (error.code === 'PROJECT_EDIT_MISMATCH') throw unbound()
      throw error
    }
  } finally { store.close() }
  const { proof } = pair
  return {
    content: [{ type: 'text', text: 'Saved inspection on ' + JSON.stringify(name) + ', version ' + next +
      ': ' + proof.status + '. ' + observation.value + ' ± ' + observation.expandedUncertainty +
      ' mm (expanded uncertainty), ' + pair.criterion.method + '. ' + proof.reason }],
    details: { projectId, snapshotId, revision: next, inspection: pair }
  }
}

export default definePluginEntry({
  id: base.id, name: base.name, description: base.description,
  register(api) {
    base.register({ pluginConfig: api.pluginConfig, registerTool(tool) {
      api.registerTool({
        ...tool,
        description: tool.description + ' Use recordInspection with exact name, expectedRevision, criterionId and observation only. The host binds the original store; never supply or refresh an inspection token.',
        parameters: {
          ...tool.parameters,
          properties: { ...tool.parameters.properties, ...requestFields,
            action: { type: 'string', enum: [...tool.parameters.properties.action.enum, 'recordInspection'] } },
          anyOf: [
            ...tool.parameters.anyOf.map(branch => ({
              ...branch, not: { anyOf: [
                { required: ['action'], properties: { action: requestFields.action } },
                ...['expectedRevision', 'criterionId', 'observation'].map(field => ({ required: [field] }))
              ] }
            })),
            { required: Object.keys(requestFields), properties: { action: requestFields.action }, maxProperties: 5 }
          ]
        },
        async execute(id, input) {
          return input?.action === 'recordInspection'
            ? record(tool, id, input, api.pluginConfig)
            : tool.execute(id, input)
        }
      })
    } })
  }
})
