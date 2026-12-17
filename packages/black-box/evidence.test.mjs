import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { simulatePromotion } from './evidence.mjs'

function fixture() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const stages = ['observe','propose','trial','verify','promote'].map((stage, i) =>
    ({ stage, actor:'alias'+i, evidenceId:'receipt'+i, passed:true }))
  const report = { candidateId:'c1', target:'review-checklist', stages }
  const principals = new Map(stages.map(({ actor }, i) => [actor, 'person'+i]))
  const review = { candidateId:'c1', candidateHash:'a'.repeat(64), criteriaHash:'b'.repeat(64),
    runId:'trial-1', publicKey, principals }
  const signatures = new Map()
  function issue() {
    for (const { stage, actor, evidenceId, passed } of stages) {
      const message = JSON.stringify(['iron-bird/checklist/v1', 'trial-1', 'c1',
        'a'.repeat(64), 'b'.repeat(64), stage, principals.get(actor), evidenceId, passed])
      signatures.set(evidenceId, sign(null, Buffer.from(message), privateKey))
    }
  }
  issue()
  return { report, review, signatures, issue,
    check: () => simulatePromotion(report, review, signatures) }
}

test('require every signed stage and the exact reviewed checklist, criteria and run', () => {
  const { report, review, signatures, check } = fixture()
  const before = structuredClone(report)
  assert.equal(check(), true)
  assert.deepEqual(report, before)
  for (const patch of [{ candidateHash:'c'.repeat(64) }, { criteriaHash:'d'.repeat(64) },
    { runId:'trial-2' }, { publicKey:generateKeyPairSync('ed25519').publicKey }])
    assert.equal(simulatePromotion(report, { ...review, ...patch }, signatures), false)
  for (const key of signatures.keys()) {
    const missing = new Map(signatures)
    missing.delete(key)
    assert.equal(simulatePromotion(report, review, missing), false)
  }
  signatures.set('receipt4', signatures.get('receipt1'))
  assert.equal(check(), false)
})

test('even correctly signed aliases cannot verify or approve their own work', () => {
  for (const [actor, other] of [[3,1],[3,2],[4,1],[4,2],[4,3]]) {
    const { review, issue, check } = fixture()
    review.principals.set('alias'+actor, 'person'+other)
    issue()
    assert.equal(check(), false)
  }
})

test('a reported pass cannot replace a signed failure or authorize protected edits', () => {
  const { report, issue, check } = fixture()
  for (const target of ['policy','permissions','evaluation']) {
    report.target = target
    assert.equal(check(), false)
  }
  report.target = 'review-checklist'
  report.stages[2].passed = false
  issue()
  report.stages[2].passed = true
  assert.equal(check(), false)
})
