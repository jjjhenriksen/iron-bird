import test from 'node:test'
import assert from 'node:assert/strict'
import { waiverApplies } from './waiver.mjs'

const base = { schemaVersion: 1, projectId: 'fixture', revision: 1 }
const failure = Object.freeze({ ...base, id: 'load', status: 'failed', measured: 12 })
const waiver = Object.freeze({ ...base, id: 'temporary', failureId: 'load', failureRevision: 1,
  approved: true, startsAt: 100, expiresAt: 200 })

test('reliance ends at expiry without clearing the failure', () => {
  for (const [at, expected] of [[99,false],[100,true],[199,true],[200,false],[201,false]]) {
    assert.equal(waiverApplies(failure, waiver, at), expected)
    assert.equal(failure.status, 'failed')
    assert.equal(failure.measured, 12)
  }
})

test('no transfer to other projects, findings, revisions or outcomes', () => {
  for (const patch of [{ projectId: 'other' }, { id: 'other' }, { revision: 2 }, { status: 'unknown' }]) {
    assert.equal(waiverApplies({ ...failure, ...patch }, waiver, 150), false)
  }
  for (const approved of [false, 'true']) {
    assert.equal(waiverApplies(failure, { ...waiver, approved }, 150), false)
  }
})

test('invalid clocks and empty or reversed windows fail closed', () => {
  for (const at of [NaN, '150', 150.5, 2 ** 53]) {
    assert.throws(() => waiverApplies(failure, waiver, at), TypeError)
  }
  for (const expiresAt of [100, 99, '200']) {
    assert.throws(() => waiverApplies(failure, { ...waiver, expiresAt }, 150), TypeError)
  }
})

test('adjacent one-millisecond waivers neither overlap nor leave a gap', () => {
  const boundary = Date.UTC(2026, 11, 22)
  const windows = [
    { ...waiver, startsAt: boundary - 1, expiresAt: boundary },
    { ...waiver, id: 'extension', startsAt: boundary, expiresAt: boundary + 1 }
  ]
  const active = at => windows.filter(w => waiverApplies(failure, w, at)).map(w => w.id)
  assert.deepEqual(active(boundary - 1), ['temporary'])
  assert.deepEqual(active(boundary), ['extension'])
  assert.deepEqual(active(boundary + 1), [])
  assert.equal(failure.status, 'failed')
})
