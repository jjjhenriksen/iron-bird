import test from 'node:test'
import assert from 'node:assert/strict'
import { eligibleForPromotion } from './index.mjs'

test('five independent gates; never promote policy, evaluation or authority changes', () => {
  const stages = ['observe', 'propose', 'trial', 'verify', 'promote'].map(stage => ({
    stage, actor: stage + '-agent', evidenceId: stage + '-artifact', passed: true,
  }))
  const report = { candidateId: 'c1', target: 'review-checklist', stages }
  assert.equal(eligibleForPromotion(report), true)
  for (const target of ['evaluation', 'permissions', 'policy']) {
    assert.equal(eligibleForPromotion({ ...report, target }), false)
    assert.equal(eligibleForPromotion({ ...report, [target]: true }), false)
    assert.equal(eligibleForPromotion({ ...report, stages: stages.with(1, { ...stages[1], [target]: true }) }), false)
  }
  for (let i = 0; i < stages.length; i++) {
    assert.equal(eligibleForPromotion({ ...report, stages: stages.slice(0, i) }), false)
    assert.equal(eligibleForPromotion({ ...report, stages: stages.with(i, { ...stages[i], passed: false }) }), false)
  }
  for (const variant of [stages.toReversed(), stages.with(3, { ...stages[3], actor: stages[1].actor }),
    stages.with(4, { ...stages[4], evidenceId: stages[0].evidenceId })]) {
    assert.equal(eligibleForPromotion({ ...report, stages: variant }), false)
  }
})
