import test from 'node:test'
import assert from 'node:assert/strict'
import { holdContract } from '../proof/bridge-hold.mjs'
import { bridgeBrief, validateBridgeBrief } from './bridge-brief.mjs'

test('the synthetic brief matches Proof and grants review readiness only', () => {
  for (const [key, value] of Object.entries(holdContract)) assert.equal(bridgeBrief[key], value)
  assert.equal(bridgeBrief.massExclusiveGrams, 500)
  assert.equal(bridgeBrief.costExclusiveCents, 1500)
  assert.deepEqual(validateBridgeBrief(JSON.parse(JSON.stringify(bridgeBrief))), {
    synthetic: true, readyForReview: true, gaps: [], needsFreshRevision: false
  })
})

test('each missing condition is named; multiple gaps survive together', () => {
  for (const key of ['spanMm', 'supports', 'placement', 'minimumMs', 'failure',
    'uncertainty', 'costBasis', 'briefRevision', 'projectId', 'revision', 'specimen',
    'adhesive', 'cure', 'minimumGrams', 'contractId', 'synthetic',
    'massExclusiveGrams', 'costExclusiveCents']) {
    const draft = { ...bridgeBrief }
    delete draft[key]
    const result = validateBridgeBrief(draft)
    assert.equal(result.readyForReview, false)
    assert.deepEqual(result.gaps, [key])
  }
  assert.deepEqual(validateBridgeBrief({ ...bridgeBrief, supports: ' ', costBasis: null }).gaps,
    ['supports', 'costBasis'])
})

test('duration changes require a fresh brief and cannot reuse the old hold pin', () => {
  for (const minimumMs of [30000, 90000]) {
    const changed = { ...bridgeBrief, minimumMs }
    const stale = validateBridgeBrief(changed)
    assert.equal(stale.readyForReview, false)
    assert.equal(stale.needsFreshRevision, true)
    assert.deepEqual(stale.gaps, ['minimumMs'])
    const fresh = validateBridgeBrief({ ...changed, briefRevision: 2 })
    assert.equal(fresh.needsFreshRevision, false)
    assert.equal(fresh.readyForReview, false)
    assert.deepEqual(fresh.gaps, ['briefRevision', 'minimumMs'])
  }
})

test('trade identity, mismatched specimen, ambiguous or malformed inputs cannot pass', () => {
  const trade = { projectId: 'stick-bridge', revision: 'A' }
  assert.deepEqual(validateBridgeBrief({ ...bridgeBrief, ...trade }).gaps, ['projectId', 'revision'])
  for (const patch of [{ specimen: 'B' }, { minimumMs: '60000' }, { spanMm: NaN },
    { duration: 30 }, { uncertainty: 'ignore' }, { failure: '' }, { briefRevision: 0 }])
    assert.equal(validateBridgeBrief({ ...bridgeBrief, ...patch }).readyForReview, false)
  for (const input of [null, [], Object.create(bridgeBrief)])
    assert.equal(validateBridgeBrief(input).readyForReview, false)
})
