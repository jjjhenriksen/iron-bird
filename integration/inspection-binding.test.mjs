import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectionContract } from '../packages/proof/inspection.mjs'
import { bindInspection } from './inspection-binding.mjs'

const pin = { schemaVersion: 1, projectId: 'demo-a', revision: 1 }
const scope = { specimenId: 'A1', designRevision: 'A', asBuilt: 'A', dimension: 'width',
  conditions: '20 °C', unit: 'mm', nominal: 10 }
const build = tolerance => inspectionContract(pin.projectId, pin.revision, { ...scope, tolerance })
const contract = build(0.05)
const method = 'simulated dimensional inspection'
const criterion = { ...pin, id: 'CR-002', quantity: 'absolute width deviation from 10 mm',
  condition: scope.conditions, unit: 'mm', comparator: '<=', limit: 0.05, method }
const { nominal, ...observationScope } = scope
const first = { ...pin, ...observationScope, id: 'inspection-1', method, author: 'fixture',
  source: 'synthetic fixture', recordedAt: '2026-12-21T12:00:00Z', value: 10.04, expandedUncertainty: 0.03 }
const second = { ...first, id: 'inspection-2', recordedAt: '2026-12-21T13:00:00Z',
  value: 10.02, expandedUncertainty: 0.01 }
const run = changes => bindInspection({ criterion, expectedContract: contract, contract, observation: first, ...changes })

test('binds exact criterion and preserves inconclusive, remeasurement and disjoint results', () => {
  const { proof } = run()
  assert.equal(proof.status, 'inconclusive')
  assert.deepEqual(proof.interval, [10.01, 10.07])
  assert.deepEqual(proof.allowed, [9.95, 10.05])
  const next = run({ observation: second, previousResult: proof })
  assert.equal(next.proof.status, 'accepted')
  assert.deepEqual(next.proof.interval, [10.01, 10.03])
  assert.deepEqual(next.criterion, criterion)
  assert.equal(proof.status, 'inconclusive')
  assert.equal(run({ observation: { ...second, value: 10.09 } }).proof.status, 'rejected')
})
test('refuses canonical wider contract with same pins even when both would pass', () => {
  for (const observation of [first, second]) {
    assert.throws(() => run({ contract: build(0.1), observation }), /contract mismatch: tolerance/)
  }
  assert.throws(() => run({ criterion: { ...criterion, limit: 0.1 }, observation: second }), /inclusive tolerance/)
})
test('rejects strict comparison, missing binding and incompatible method or scope', () => {
  assert.throws(() => run({ criterion: { ...criterion, comparator: '<' } }), /inclusive tolerance/)
  for (const key of ['criterion', 'expectedContract', 'contract', 'observation']) {
    assert.throws(() => run({ [key]: undefined }), /requires/)
  }
  for (const key of ['quantity', 'condition', 'method', 'revision']) {
    assert.throws(() => run({ criterion: { ...criterion, [key]: undefined } }), /CR-002/)
  }
  for (const [key, value] of Object.entries({ specimenId: 'A2', unit: 'in', method: 'other',
    revision: 2, projectId: 'other', asBuilt: 'B', designRevision: 'B' })) {
    assert.throws(() => run({ observation: { ...first, [key]: value } }), /CR-002/)
  }
  assert.throws(() => run({ contract: { ...contract, dependencies: [] } }), /dependencies/)
})
test('keeps inclusive boundaries exact and rejects unsupported precision', () => {
  for (const [value, status] of [[10.04, 'accepted'], [10.040001, 'inconclusive'],
    [9.96, 'accepted'], [9.959999, 'inconclusive']]) {
    assert.equal(run({ observation: { ...second, value } }).proof.status, status)
  }
  assert.throws(() => run({ observation: { ...second, value: 10.0400001 } }), /nanometre/)
})
test('will not rely on inconsistent prior content or repeated observation', () => {
  const { proof } = run()
  for (const change of [{ projectId: 'other' }, { status: 'accepted' },
    { observation: { ...first, specimenId: 'A2' } }, { interval: [10, 10] }]) {
    assert.throws(() => run({ observation: second, previousResult: { ...proof, ...change } }), /CR-002/)
  }
  assert.throws(() => run({ previousResult: proof }), /distinct ID/)
})

test('validates and evaluates one observation snapshot', () => {
  let reads = 0
  const changing = { ...first, get method() {
    return reads++ === 0 ? method : 'different synthetic method'
  } }
  const { proof } = run({ observation: changing })
  assert.equal(proof.observation.method, method)
  assert.equal(reads, 1)
})
