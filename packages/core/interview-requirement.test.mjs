import test from 'node:test'
import assert from 'node:assert/strict'
import { draftRequirement, evaluateDraft } from './interview-requirement.mjs'

const base = { schemaVersion: 1, projectId: 'synthetic', revision: 1 }
const answer = { ...base, id: 'F2:R1', words: 'At 25°C the gap must be at most 5 mm.' }
const proposal = { ...base, id: 'C1', quantity: 'gap', unit: 'mm',
  condition: '25°C', comparator: '<=', limit: 5 }
const sample = { ...base, id: 'C1', quantity: 'gap', unit: 'mm', condition: '25°C', value: 5 }

test('reopen a proposed criterion with its exact answer and inclusive boundary', () => {
  const input = { ...answer }
  const draft = JSON.parse(JSON.stringify(draftRequirement(input, proposal)))
  input.words = 'changed'
  assert.deepEqual(draft.source, answer)
  assert.equal(draft.status, 'draft')
  assert.equal(evaluateDraft(draft, answer, sample), true)
  assert.equal(evaluateDraft(draft, answer, { ...sample, value: 5.1 }), false)
  const strict = draftRequirement(answer, { ...proposal, revision: 2, comparator: '<' })
  assert.equal(evaluateDraft(strict, answer, { ...sample, revision: 2 }), false)
  assert.throws(() => evaluateDraft(strict, answer, sample), /scope/)
})

test('missing terms stay incomplete even if the saved status is changed', () => {
  for (const key of ['unit', 'quantity', 'condition', 'limit', 'comparator']) {
    const terms = { ...proposal }
    delete terms[key]
    const draft = draftRequirement(answer, terms)
    assert.deepEqual(JSON.parse(JSON.stringify(draft)), draft)
    assert.deepEqual(draft.gaps, [key])
    assert.equal(draft.status, 'incomplete')
    assert.throws(() => evaluateDraft({ ...draft, status: 'draft', gaps: [] }, answer, sample), /Incomplete/)
  }
})

test('neither a stale answer nor an out-of-scope sample yields a verdict', () => {
  const draft = draftRequirement(answer, proposal)
  for (const patch of [{ revision: '1' }, { id: 'F2:R2' }, { words: 'different' }, { projectId: 'other' }])
    assert.throws(() => evaluateDraft(draft, { ...answer, ...patch }, sample), /Stale/)
  for (const patch of [{ condition: '20°C' }, { unit: 'cm' }, { quantity: 'length' },
    { value: NaN }, { value: '5' }, { id: 'C2' }, { projectId: 'other' }])
    assert.throws(() => evaluateDraft(draft, answer, { ...sample, ...patch }), /scope/)
})
