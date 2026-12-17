import test from 'node:test'
import assert from 'node:assert/strict'
import { createExercise } from './rubric.mjs'
import { benchHint } from './hint.mjs'

const instructor = {}
const criterion = 'measurement-uncertainty'
const bench = createExercise('bench', instructor)
bench.publish(instructor, [criterion, 'Private key: overlap alone is inconclusive'])
const attempt = bench.start('learner', 'first')

test('ask about the interval without reading or echoing the answer key', () => {
  const work = {
    reading: 10.04,
    get answerKey() { assert.fail('read the key') },
    notes: '10.01–10.07 mm: inconclusive'
  }
  assert.deepEqual(benchHint(attempt, work), {
    criterion, revision: 1,
    question: 'Which interval applies to your reading once you include measurement uncertainty?'
  })
})

test('the question disappears when the learner supplies uncertainty', () => {
  for (const uncertainty of [undefined, null, '  '])
    assert.ok(benchHint(attempt, { reading: 10.04, uncertainty }))
  for (const uncertainty of [0.03, 0])
    assert.equal(benchHint(attempt, { reading: 10.04, uncertainty }), null)
  assert.equal(benchHint(attempt, {}), null)
})

test('use the pinned criterion, not an unrelated exercise or later rubric', () => {
  const course = createExercise('bench', instructor)
  course.publish(instructor, [criterion])
  const original = course.start('learner', 'old')
  course.publish(instructor, ['identify-specimen'])
  const work = { reading: 10.04 }
  assert.equal(benchHint(original, work).revision, 1)
  assert.equal(benchHint(course.start('learner', 'new'), work), null)
  assert.equal(benchHint({ ...original, exerciseId: 'flight' }, work), null)
})
