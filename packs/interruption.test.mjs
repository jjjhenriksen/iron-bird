import test from 'node:test'
import assert from 'node:assert/strict'
import { assessRecovery } from './interruption.mjs'

const brief = { required: ['check', 'submit', 'confirm'], critical: ['submit'],
  before: ['check', 'submit'] }

test('equal completion hides a duplicate submission but a recheck is harmless', () => {
  const resume = step => assessRecovery({ ...brief, after: [step, 'confirm'] })
  assert.deepEqual(resume('check'), { complete: true, duplicates: [] })
  assert.deepEqual(resume('submit'), { complete: true, duplicates: [
    { step: 'submit', first: 2, repeated: 3, phase: 'after' }
  ] })
})

test('extra submissions cannot replace confirmation or erase earlier repeats', () => {
  const result = assessRecovery({ ...brief, before: [...brief.before, 'submit'], after: ['submit'] })
  assert.deepEqual(result, { complete: false, duplicates: [
    { step: 'submit', first: 2, repeated: 3, phase: 'before' },
    { step: 'submit', first: 2, repeated: 4, phase: 'after' }
  ] })
})

test('reject a missing trace or undefined critical step', () => {
  assert.throws(() => assessRecovery(brief), TypeError)
  assert.throws(() => assessRecovery({ ...brief, critical: ['send'], after: [] }), TypeError)
})

test('moving the interruption changes phase but not duplicate positions', () => {
  const trace = ['check', 'submit', 'confirm', 'check', 'submit', 'confirm']
  for (let split = 0; split <= trace.length; split++) {
    const result = assessRecovery({ ...brief, critical: ['submit', 'confirm'],
      before: trace.slice(0, split), after: trace.slice(split) })
    assert.deepEqual(result, { complete: true, duplicates: [
      { step: 'submit', first: 2, repeated: 5, phase: split >= 5 ? 'before' : 'after' },
      { step: 'confirm', first: 3, repeated: 6, phase: split >= 6 ? 'before' : 'after' }
    ] })
  }
})
