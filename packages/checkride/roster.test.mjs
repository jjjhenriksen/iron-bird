import test from 'node:test'
import assert from 'node:assert/strict'
import { createProjectCheckride } from './index.mjs'

const initial = { projectId: 'flight', required: ['systems', 'test', 'design'], minimum: 3 }
const spec = { projectId: 'flight', schemaVersion: 1, id: 'first', revision: 1, scope: 'wing',
  reviewers: [...initial.required, 'stress'].map(id => ({ id, kind: 'agent' })) }

test('reopen with the added specialist but without previous session IDs', () => {
  const first = createProjectCheckride(spec, initial)
  const saved = JSON.parse(JSON.stringify(first.roster))
  assert.deepEqual(saved, { ...initial, required: [...initial.required, 'stress'] })
  const next = { ...spec, id: 'second', revision: 2 }
  const reopened = createProjectCheckride(next, saved)
  assert.deepEqual(reopened.roster, saved)
  const ids = [...first.board.sessions, ...reopened.board.sessions].map(task => task.sessionId)
  assert.equal(new Set(ids).size, 8)
  const three = spec.reviewers.slice(0, 3)
  assert.throws(() => createProjectCheckride({ ...next, reviewers: three }, saved), /missing specialist/)
  const swap = [...three, { id: 'other', kind: 'agent' }]
  assert.throws(() => createProjectCheckride({ ...next, reviewers: swap }, saved), /missing specialist/)
  assert.throws(() => createProjectCheckride(next, saved, 2), /minimum/)
  assert.throws(() => createProjectCheckride({ ...next, projectId: 'other' }, saved), /project/)
})

test('a raised instructor minimum survives reopening even with enough reviewers', () => {
  const raised = createProjectCheckride(spec, initial, 4)
  const saved = JSON.parse(JSON.stringify(raised.roster))
  assert.equal(saved.minimum, 4)
  const next = { ...spec, id: 'recheck', revision: 2 }
  assert.equal(createProjectCheckride(next, saved).roster.minimum, 4)
  assert.throws(() => createProjectCheckride(next, saved, 3), /reduced or invalid minimum/)
  assert.equal(createProjectCheckride(next, saved, 4).roster.minimum, 4)
})
