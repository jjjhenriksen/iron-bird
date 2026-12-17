import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectionDemo, inspect, invalidate, flightDemo } from './index.mjs'

const { before, after, stale, transfer, pending } = inspectionDemo('p')
const { contract, observation } = before

test('#29 inclusive endpoints, overlap and disjoint intervals in mm', () => {
  assert.deepEqual(before.interval, [10.01, 10.07])
  assert.deepEqual(before.allowed, [9.95, 10.05])
  assert.equal(before.status, 'inconclusive')
  for (const [value, expandedUncertainty, status] of [
    [10, 0.05, 'accepted'], [9.95, 0, 'accepted'], [10.05, 0, 'accepted'],
    [10.06, 0.01, 'inconclusive'], [9.94, 0.01, 'inconclusive'],
    [9.93, 0.01, 'rejected'], [10.060001, 0.01, 'rejected'], [10, 0.1, 'inconclusive']
  ]) {
    assert.equal(inspect(contract, { ...observation, value, expandedUncertainty }).status, status)
  }
  for (const expandedUncertainty of [-1, NaN, 0.0000001, null]) {
    assert.throws(() => inspect(contract, { ...observation, expandedUncertainty }), TypeError)
  }
})

test('#30 no transfer across scope, preserve B history and unrelated checks', () => {
  assert.equal(transfer.status, 'blocked')
  for (const key of ['specimenId', 'designRevision', 'asBuilt', 'conditions', 'dimension',
    'unit', 'projectId', 'revision', 'source', 'author', 'recordedAt']) {
    assert.equal(inspect(contract, { ...observation, [key]: '' }).status, 'blocked', key)
  }
  assert.deepEqual(stale.map(r => r.status), ['stale', 'stale'])
  assert.equal(after.contract.designRevision, 'B')
  const flight = flightDemo('p').after
  assert.equal(invalidate([flight], pending.contract.dependencies)[0].status, 'passed')
  assert.deepEqual(JSON.parse(JSON.stringify(before)), before)
})

test('#31 only a supplied fresh measurement changes the decision', () => {
  assert.equal(before.needsObservation, true)
  assert.equal(inspect(contract, observation).status, 'inconclusive')
  assert.notEqual(observation.id, after.observation.id)
  assert.equal(after.status, 'accepted')
  assert.deepEqual(after.interval, [10.02, 10.04])
  assert.match(after.reason, /cannot establish batch/)
  assert.equal(pending.status, 'blocked')
  assert.equal(pending.needsObservation, true)
  assert.equal('observation' in pending, false)
  assert.match(pending.reason, /S2.*C/)
})
