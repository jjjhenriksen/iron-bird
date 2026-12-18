import assert from 'node:assert/strict'
import test from 'node:test'
import { quarantineRegister } from '../../packages/core/quarantine.mjs'
import { assessCohort } from './effectiveness.mjs'

const design = { schemaVersion: 1, projectId: 'synthetic', id: 'housing', revision: 2 }
const bore = { ...design, id: 'bore', method: 'measurement' }
const register = quarantineRegister(design, [bore], [{ design, requirement: bore,
  method: bore.method, instrument: 'gauge', samplingRule: 'every item' }], {})
register.fail(1, 'F1', 'bore')
const scope = { projectId: 'synthetic', designId: 'housing', designRevision: 2,
  serial: 1, failureId: 'F1', characteristic: 'bore', revision: 2 }
const pin = { id: 'C1', scope, rootCause: 'Wrong gauge selection',
  correction: 'Replace gauge', prevention: 'Check gauge ID before use', completedAt: 4 }
const action = { ...pin, serial: 1, failureId: 'F1' }
const criterion = { rule: 'all-pass', serials: [3, 4], action: pin }
const unit = serial => ({ serial, id: 'I' + serial, action: pin, builtAt: 5, observedAt: 6,
  criterion: structuredClone(criterion), outcome: 'pass' })
const run = rows => assessCohort(register, action, criterion, rows)

test('only a complete later cohort meets all-pass; no release', () => {
  assert.equal(run([unit(4), unit(3)]).status, 'passed')
  const failed = run([unit(3), { ...unit(4), outcome: 'fail' }])
  assert.equal(failed.status, 'failed')
  assert.deepEqual(failed.failed, [4])
  assert.equal(register.state(1).status, 'quarantined')
})

test('missing, duplicate, off-scope or stale evidence stays inconclusive', () => {
  for (const rows of [undefined, [], [unit(3)], [unit(3), unit(3)], [unit(3), unit(5)]])
    assert.equal(run(rows).status, 'inconclusive')
  for (const change of [{ builtAt: 4 }, { observedAt: 4 }, { id: 'I3' }, { outcome: 'unknown' },
    { action: { ...pin, correction: 'other' } }, { criterion: { ...criterion, serials: [4] } }])
    assert.equal(run([unit(3), { ...unit(4), ...change }]).status, 'inconclusive')
})

test('empty, repeated, original-unit and changed action pins cannot define the cohort', () => {
  for (const change of [{ serials: [] }, { serials: [3, 3] }, { serials: [1] },
    { action: { ...pin, completedAt: 3 } }])
    assert.throws(() => assessCohort(register, action, { ...criterion, ...change }))
})
