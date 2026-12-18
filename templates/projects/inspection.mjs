import { composeProject } from './index.mjs'
import mechanical from './mechanical.json' with { type: 'json' }
import { inspectionContract, inspect } from '../../packages/proof/inspection.mjs'

const plan = composeProject({ release: false }, mechanical)
const scope = {
  specimenId: 'S1', designRevision: 'B', asBuilt: 'machined B',
  conditions: '20 C', dimension: 'bore', nominal: 10, tolerance: 0.05
}
const contract = inspectionContract('synthetic', 1, scope)
const reading = {
  ...scope, schemaVersion: 1, projectId: 'synthetic', revision: 1, unit: 'mm',
  source: 'Synthetic gauge log', author: 'Synthetic inspector',
  id: 'first', recordedAt: '2026-05-01T12:00:00Z', value: 10.04, expandedUncertainty: 0.03
}
const first = inspect(contract, reading)
const repeat = { ...reading, id: 'second', recordedAt: '2026-05-01T13:00:00Z',
  value: 10.03, expandedUncertainty: 0.01 }
const next = inspectionContract('synthetic', 1, { ...scope, specimenId: 'S2' })
console.log(JSON.stringify({
  synthetic: true, plan, request: plan.defaults.evidence.inspection,
  missing: inspect(contract).status, first: first.status,
  repeat: inspect(contract, repeat, first).status, transfer: inspect(next, repeat).status
}))
