import assert from 'node:assert/strict'
import test from 'node:test'
import { quarantineRegister } from './quarantine.mjs'
import { assessEffectiveness } from './effectiveness.mjs'

const design = { schemaVersion: 1, projectId: 'synthetic', id: 'housing', revision: 2 }
const bore = { ...design, id: 'bore', method: 'measurement' }
const register = quarantineRegister(design, [bore], [{ design, requirement: bore,
  method: bore.method, instrument: 'gauge', samplingRule: 'every item' }], {})
register.fail(1, 'F1', 'bore')
register.fail(2, 'F2', 'bore')
const scope = { projectId: 'synthetic', designId: 'housing', designRevision: 2,
  serial: 1, failureId: 'F1', characteristic: 'bore', revision: 2 }
const pin = { id: 'C1', scope, rootCause: 'Wrong gauge selection',
  correction: 'Replace gauge', prevention: 'Check gauge ID before use', completedAt: 4 }
const action = { ...pin, serial: 1, failureId: 'F1' }
const result = { id: 'I1', action: structuredClone(pin), observedAt: 5, outcome: 'pass' }

test('only a later matching pass closes the action, never the quarantine', () => {
  assert.equal(assessEffectiveness(register, action).status, 'open')
  assert.deepEqual(assessEffectiveness(register, action, result), {
    synthetic: true, status: 'closed', action: pin, inspectionId: 'I1', observedAt: 5, outcome: 'pass'
  })
  assert.equal(register.state(1).status, 'quarantined')
})

test('old, unsuccessful, sibling and altered evidence cannot close', () => {
  for (const change of [{ observedAt: 4 }, { observedAt: 3 }, { observedAt: NaN },
    { outcome: 'fail' }, { outcome: 'inconclusive' }, { id: 'F1' },
    { action: { ...pin, scope: { ...scope, serial: 2, failureId: 'F2' } } },
    { action: { ...pin, scope: { ...scope, designRevision: 1 } } }])
    assert.equal(assessEffectiveness(register, action, { ...result, ...change }).status, 'open')
  for (const change of [{ prevention: 'changed' }, { rootCause: 'changed' },
    { correction: 'changed' }, { completedAt: null }])
    assert.equal(assessEffectiveness(register, { ...action, ...change }, result).status, 'open')
  for (const change of [{ serial: 2 }, { prevention: '' }, { scope: { ...scope, revision: 1 } }])
    assert.throws(() => assessEffectiveness(register, { ...action, ...change }, result))
})
