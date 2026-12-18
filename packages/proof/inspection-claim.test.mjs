import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectionDemo, checkInspectionClaim } from './index.mjs'

const { before, after, transfer } = inspectionDemo('synthetic')
const claim = ({ observation, contract }) => {
  const { schemaVersion, source, author, recordedAt, ...quote } = observation
  return { quote, contractId: contract.id, contractRevision: contract.revision, verdict: 'accepted' }
}

test('S1/B: exact quotation alone cannot support a pass', () => {
  const check = verdict => checkInspectionClaim(before.contract, before.observation,
    { ...claim(before), verdict })
  assert.equal(check('accepted').sourceMatched, true)
  assert.equal(check('accepted').evaluated, 'inconclusive')
  assert.equal(check('accepted').decisionSupported, false)
  assert.equal(check('inconclusive').decisionSupported, true)
})

test('fresh reading supports only the pinned decision and exact quote', () => {
  const check = changes => checkInspectionClaim(after.contract, after.observation,
    { ...claim(after), ...changes }, before)
  assert.equal(check({}).decisionSupported, true)
  assert.equal(check({ contractRevision: 2 }).decisionSupported, false)
  for (const change of [{ value: 10.02 }, { expandedUncertainty: 0 }, { unit: 'in' },
    { specimenId: 'S2' }, { designRevision: 'C' }, { id: 'other' }, { projectId: 'other' }]) {
    const result = check({ quote: { ...claim(after).quote, ...change } })
    assert.equal(result.evaluated, 'accepted')
    assert.equal(result.sourceMatched, false)
    assert.equal(result.decisionSupported, false)
  }
  for (const [contract, previous] of [[transfer.contract, undefined], [after.contract, after]]) {
    const result = checkInspectionClaim(contract, after.observation, claim(after), previous)
    assert.equal(result.evaluated, 'blocked')
    assert.equal(result.decisionSupported, false)
  }
})
