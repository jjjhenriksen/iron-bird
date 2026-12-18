import test from 'node:test'
import assert from 'node:assert/strict'
import { quarantineRegister } from './quarantine.mjs'

const authority = { role: 'inspector' }
const design = { schemaVersion: 1, projectId: 'synthetic', id: 'housing', revision: 2 }
const bore = { ...design, id: 'bore', method: 'measurement' }
const register = () => quarantineRegister(design, [bore], [{ design, requirement: bore,
  method: bore.method, instrument: 'gauge', samplingRule: 'every item' }], authority)

test('acceptance is specific to serial and failure, not a shared design', () => {
  const q = register()
  assert.equal(q.state(0).status, 'unknown')
  assert.equal(q.fail(0, 'A', 'bore').status, 'quarantined')
  q.fail(1, 'B', 'bore')
  assert.throws(() => q.dispose(authority, 1, 'A', 'accept', 'waiver'), /Invalid/)
  assert.equal(q.dispose(authority, 1, 'B', 'accept', 'waiver').status, 'accepted by disposition')
  assert.equal(q.state(0).status, 'quarantined')
  assert.equal(q.dispose(authority, 0, 'A', 'reject', 'out of tolerance').status, 'rejected')
})

test('copied authority, edited snapshot or reused decision cannot clear an open hold', () => {
  const q = register()
  const snapshot = q.fail(2, 'A', 'bore')
  snapshot.records[0].disposition = 'accept'
  assert.throws(() => q.dispose({ ...authority }, 2, 'A', 'accept', 'waiver'), /authority/)
  assert.throws(() => q.dispose(authority, 2, 'A', 'accept', ' '), /Invalid/)
  assert.equal(q.state(2).status, 'quarantined')
  q.fail(2, 'B', 'bore')
  assert.equal(q.dispose(authority, 2, 'A', 'accept', 'exception').status, 'quarantined')
  assert.throws(() => q.dispose(authority, 2, 'A', 'accept', 'again'), /Invalid/)
  assert.equal(q.dispose(authority, 2, 'B', 'accept', 'exception').status, 'accepted by disposition')
  assert.equal(q.fail(2, 'C', 'bore').status, 'quarantined')
  assert.throws(() => q.fail(2, 'C', 'bore'), /duplicate/)
  assert.throws(() => q.fail('2', 'D', 'bore'), /serial/)
  assert.throws(() => q.fail(2, 'D', 'foreign'), /Invalid/)
})

test('a rejection remains after the other failure is accepted', () => {
  const q = register()
  q.fail(7, 'A', 'bore')
  q.fail(7, 'B', 'bore')
  assert.equal(q.dispose(authority, 7, 'A', 'reject', 'defect').status, 'quarantined')
  const final = q.dispose(authority, 7, 'B', 'accept', 'exception')
  assert.equal(final.status, 'rejected')
  assert.deepEqual(final.records.map(row => row.rationale), ['defect', 'exception'])
})
