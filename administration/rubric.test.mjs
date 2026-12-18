import test from 'node:test'
import assert from 'node:assert/strict'
import { rubricService } from './rubric.mjs'

function fixture() {
  const teacher = {}
  const student = {}
  const sessions = new Map([
    [teacher, { role: 'instructor', id: 'T' }],
    [student, { role: 'learner', id: 'L' }]
  ])
  const service = rubricService('flight', sessions)
  service.edit(teacher, { criteria: ['Show units'] })
  return { teacher, student, service, sessions }
}

test('same direct edit denied to learner, accepted for instructor without a revision gap', () => {
  const { teacher, student, service } = fixture()
  const edit = { criteria: ['Check units and sign'] }
  assert.throws(() => service.edit(student, edit), /Forbidden/)
  const first = service.attempt(student, { attemptId: 'first' })
  assert.deepEqual(first.rubric, { revision: 1, criteria: ['Show units'] })
  const updated = service.edit(teacher, edit)
  assert.equal(updated.revision, 2)
  assert.deepEqual(service.attempt(student, { attemptId: 'next' }).rubric.criteria, edit.criteria)
  assert.equal(service.attempt(student, { attemptId: 'first' }), first)
})

test('request fields, copied sessions and revoked membership cannot grant access', () => {
  const { teacher, student, service, sessions } = fixture()
  sessions.delete(teacher)
  for (const actor of [student, teacher, { ...teacher }, undefined, fixture().teacher]) {
    assert.throws(() => service.edit(actor, { role: 'instructor', criteria: ['Skip'] }), /Forbidden/)
  }
  const attempt = service.attempt(student, { learnerId: 'other', attemptId: 'one' })
  assert.equal(attempt.learnerId, 'L')
  assert.equal(attempt.rubric.revision, 1)
})
