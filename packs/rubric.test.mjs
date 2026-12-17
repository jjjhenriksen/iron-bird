import test from 'node:test'
import assert from 'node:assert/strict'
import { createExercise } from './rubric.mjs'

const instructor = Object.freeze({ role: 'instructor' })
const v1 = ['State elapsed minutes']
const v2 = [...v1, 'Explain the offset change']

test('resuming keeps v1 while a new attempt uses instructor v2', () => {
  const flight = createExercise('flight', instructor)
  flight.publish(instructor, v1)
  const first = flight.start('pilot', 'first')
  flight.publish(instructor, v2)
  assert.deepEqual(flight.start('pilot', 'second').rubric, { revision: 2, criteria: v2 })
  const resumed = flight.start('pilot', 'first')
  assert.equal(resumed, first)
  assert.deepEqual(resumed.rubric, { revision: 1, criteria: v1 })
  assert.throws(() => flight.start('other', 'first'), /another learner/)
})

test('learner edits and copied instructor labels cannot publish or consume a version', () => {
  const flight = createExercise('flight', instructor)
  assert.throws(() => flight.start('pilot', 'first'), /No instructor rubric/)
  flight.publish(instructor, v1)
  for (const actor of [{ role: 'learner' }, { ...instructor }, undefined])
    assert.throws(() => flight.publish(actor, v2), /Instructor required/)
  assert.deepEqual(flight.start('pilot', 'first').rubric, { revision: 1, criteria: v1 })
  assert.equal(flight.publish(instructor, v2).revision, 2)
})

test('caller edits cannot rewrite a published rubric or replace a pin', () => {
  const flight = createExercise('flight', instructor)
  const draft = [...v1]
  const published = flight.publish(instructor, draft)
  draft[0] = 'Skip the calculation'
  const attempt = flight.start('pilot', 'first')
  assert.throws(() => { published.revision = 99 }, TypeError)
  assert.throws(() => { attempt.rubric.criteria[0] = 'Skip' }, TypeError)
  assert.throws(() => { attempt.rubric = {} }, TypeError)
  for (const invalid of [[], [' '], [{}], Array(1)])
    assert.throws(() => flight.publish(instructor, invalid), TypeError)
  assert.deepEqual(flight.start('pilot', 'second').rubric, { revision: 1, criteria: v1 })
})
