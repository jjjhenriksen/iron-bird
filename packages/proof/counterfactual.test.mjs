import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectionDemo, checkInspectionClaim } from './inspection.mjs'
import { counterfactualDemo } from './counterfactual.mjs'

test('only the repeat loses support; a saved quote cannot replace its source', () => {
  const demo = counterfactualDemo()
  const { original, removed, restored } = demo
  for (const [stage, snapshot] of Object.entries(demo)) {
    assert.equal(snapshot.stage, stage)
    const control = snapshot.unaffected
    assert.deepEqual(control, original.unaffected)
    assert.equal(control.observation.specimenId, 'S1')
    assert.equal(control.observation.designRevision, 'B')
    assert.equal(control.claim.verdict, 'accepted')
    assert.deepEqual(control.interval, [10.01, 10.07])
    assert.deepEqual(control.allowed, [9.95, 10.05])
    assert.equal(control.evaluated, 'inconclusive')
    assert.equal(control.sourceMatched, true)
    assert.equal(control.decisionSupported, false)
  }
  assert.equal(original.dependent.evaluated, 'accepted')
  assert.equal(original.dependent.decisionSupported, true)
  assert.deepEqual(original.dependent.interval, [10.02, 10.04])
  assert.deepEqual(removed.dependent.claim, original.dependent.claim)
  assert.equal(removed.dependent.observation, null)
  assert.equal(removed.dependent.interval, null)
  assert.equal(removed.dependent.evaluated, 'blocked')
  assert.equal(removed.dependent.sourceMatched, false)
  assert.equal(removed.dependent.decisionSupported, false)
  assert.deepEqual(restored.dependent, original.dependent)
  restored.dependent.claim.quote.value = 0
  restored.unaffected.observation.value = 0
  assert.deepEqual(original, counterfactualDemo().original)
  assert.deepEqual(removed, counterfactualDemo().removed)
})

test('a disjoint interval contradicts acceptance despite an exact quote', () => {
  const { dependent } = counterfactualDemo().contradictory
  assert.deepEqual(dependent.interval, [10.07, 10.09])
  assert.ok(dependent.interval[0] > dependent.allowed[1])
  assert.equal(dependent.claim.verdict, 'accepted')
  assert.equal(dependent.sourceMatched, true)
  assert.equal(dependent.evaluated, 'rejected')
  assert.equal(dependent.decisionSupported, false)
})

test('neither a changed contract pin nor an altered quote recovers support', () => {
  const { before } = inspectionDemo()
  const { claim, observation } = counterfactualDemo().restored.dependent
  for (const change of [{ contractRevision: 2 }, { quote: { ...claim.quote, value: 10 } }]) {
    const result = checkInspectionClaim(before.contract, observation, { ...claim, ...change }, before)
    assert.equal(result.evaluated, 'accepted')
    assert.equal(result.decisionSupported, false)
  }
})
