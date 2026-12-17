import test from 'node:test'
import assert from 'node:assert/strict'
import { assessUse } from './index.mjs'

const pin = { schemaVersion: 1, projectId: 'flight', revision: 2 }
const scope = { ...pin, id: 'clock', intendedUse: 'read an overnight arrival' }
const spec = { ...pin, subjectId: scope.id, id: 'test', sourceId: 'elapsed-time',
  kind: 'specification', passed: true }
const study = { ...spec, id: 'trial', sourceId: 'synthetic-task', kind: 'representative-use',
  intendedUse: scope.intendedUse }
const reopen = value => JSON.parse(JSON.stringify(value))

test('a passing elapsed-time check leaves usability unknown on reopen', () => {
  const saved = reopen(assessUse(scope, spec))
  assert.equal(saved.verification, 'supported')
  assert.equal(saved.validation, 'unknown')
  assert.deepEqual(assessUse(saved.scope, saved.specification, saved.study), saved)
})

test('representative use can contradict a passing specification', () => {
  assert.equal(reopen(assessUse(scope, spec, study)).validation, 'supported')
  const failed = assessUse(scope, spec, { ...study, passed: false })
  assert.equal(failed.verification, 'supported')
  assert.equal(failed.validation, 'contradicted')
})

test('reject recycled or unrelated evidence', () => {
  for (const patch of [{ id: spec.id }, { sourceId: spec.sourceId }, { kind: spec.kind },
    { projectId: 'other' }, { revision: '2' }, { subjectId: 'other' },
    { intendedUse: 'book a flight' }, { passed: 'yes' }]) {
    assert.throws(() => assessUse(scope, spec, { ...study, ...patch }), TypeError)
  }
  assert.throws(() => assessUse(scope, { ...spec, revision: 1 }), TypeError)
})
