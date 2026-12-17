import test from 'node:test'
import assert from 'node:assert/strict'
import { checkHoldout } from './overlap.mjs'

const tuning = [{ name: 'bench', topic: 'power', content: 'Café sensor: 5 mW' }]

test('renaming or reformatting a tuning case cannot hide overlap', () => {
  for (const content of ['Café sensor: 5 mW', ' Cafe\u0301\t sensor:\r\n5  mW ']) {
    assert.throws(() => checkHoldout(tuning, [
      { content: 'Other case' }, { name: 'fresh', topic: 'other', content }
    ]), { message: 'Held-out case overlaps tuning content' })
  }
})

test('distinct cases on the same topic retain numerical and unit differences', () => {
  const heldOut = ['Café sensor: 6 mW', 'Café sensor: 5 MW'].map(content => ({ topic: 'power', content }))
  assert.deepEqual(checkHoldout(tuning, heldOut), { checked: 2 })
})

test('missing or unusable inputs cannot produce a clean result', () => {
  assert.throws(() => checkHoldout(tuning, []), TypeError)
  for (const row of [null, {}, { content: ' ' }, { content: '\ud800' }]) {
    assert.throws(() => checkHoldout([row], tuning), TypeError)
    assert.throws(() => checkHoldout(tuning, [row]), TypeError)
  }
})

test('normalization matches canonical text and spacing without folding engineering notation', () => {
  const source = [{ content: 'Café: -5 m²' }]
  for (const content of ['Cafe\u0301: -5 m²', 'Café:\u00a0-5\t m²']) {
    assert.throws(() => checkHoldout(source, [{ content }]), /overlaps tuning content/)
    assert.throws(() => checkHoldout([{ content }], source), /overlaps tuning content/)
  }
  const distinct = ['Café: -5 m2', 'Café: +5 m²', 'Café: -5 M²']
  assert.deepEqual(checkHoldout(source, distinct.map(content => ({ content }))), { checked: 3 })
})
