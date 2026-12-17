import test from 'node:test'
import assert from 'node:assert/strict'
import { offerFlight } from './progression.mjs'
import { report } from './exercise.mjs'

const pass = { learnerId: 'pilot', projectId: 'demo', revision: 1, exerciseId: 'B', status: 'passed' }
const fail = { ...pass, status: 'failed' }

test('offer the UTC exercise until a matching pass unlocks the offset exercise', () => {
  const start = offerFlight('pilot')
  assert.equal(start.stage, 1)
  assert.equal(start.unlocked, false)
  assert.equal(start.exercise.exerciseId, 'B')
  assert.match(start.exercise.departure, /Z$/)
  const history = [fail, { ...pass, exerciseId: 'other' }]
  assert.deepEqual(offerFlight('pilot', history), start)
  const next = offerFlight('pilot', [...history, pass])
  assert.equal(next.stage, 2)
  assert.equal(next.unlocked, true)
  assert.deepEqual(next.exercise, {
    exerciseId: 'A', departure: '2027-03-14T23:30-07:00', arrival: '2027-03-15T06:15-04:00'
  })
})

test('no amount of attempts, checkboxes or stock results unlock stage two', () => {
  const outcomes = [...Array(100).fill(fail), ...report.software, null,
    { ...pass, status: undefined, completed: true }, { ...pass, status: 'not-run' }]
  assert.equal(offerFlight('pilot', outcomes).stage, 1)
})

test('do not combine partial matches across learners, projects, revisions or tasks', () => {
  const outcomes = [{ learnerId: 'copilot' }, { projectId: 'other' }, { revision: 2 },
    { revision: '1' }, { exerciseId: 'A' }].map(change => ({ ...pass, ...change }))
  assert.equal(offerFlight('pilot', outcomes).unlocked, false)
  assert.throws(() => offerFlight(' ', [pass]), TypeError)
})

test('a pass remains earned within its revision regardless of record order', () => {
  assert.deepEqual(offerFlight('pilot', [pass, fail]), offerFlight('pilot', [pass]))
})
