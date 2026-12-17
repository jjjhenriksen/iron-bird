import test from 'node:test'
import assert from 'node:assert/strict'
import { flightContract, verifyFlight, flightDemo, invalidate } from './index.mjs'

test('#26 CR-001 correct labels survive elapsed-time correction', () => {
  const { before, after } = flightDemo()
  assert.equal(before.status, 'failed')
  assert.equal(before.reason, 'Mismatch: A elapsed minutes')
  assert.deepEqual(before.cases.map(c => c.actual), [{ minutes: 405, days: 1 }, { minutes: 225, days: 0 }])
  assert.deepEqual(after.cases.map(c => c.actual), [{ minutes: 225, days: 1 }, { minutes: 225, days: 0 }])
  assert.equal(after.status, 'passed')
  assert.deepEqual(JSON.parse(JSON.stringify(after)), after)
})

test('#27 only changed dependencies stale; rerun pinned to revision 2', () => {
  const { before, stale, after } = flightDemo('p')
  assert.equal(stale.status, 'stale')
  assert.equal(stale.previousStatus, 'failed')
  assert.equal(before.status, 'failed')
  assert.equal(after.contractRevision, 2)
  assert.notEqual(after.id, before.id)
  const other = flightDemo('other').before
  const unrelated = { ...before, dependencies: [{ id: 'bench', revision: 1 }] }
  const updated = invalidate([before, after, other, unrelated], [{ ...after.dependencies[1], projectId: 'p' }])
  assert.deepEqual(updated.map(r => r.status), ['stale', 'passed', 'failed', 'failed'])
  assert.equal(invalidate([after], [{ id: 'CR-001', revision: '2' }])[0].status, 'stale')
})

test('#28 missing, unauthorized, broken and incomplete runners block', () => {
  const contract = flightContract('p', 1)
  let calls = 0
  const runner = () => { calls++; throw Error() }
  assert.equal(verifyFlight(contract, { runner }).status, 'blocked')
  assert.equal(calls, 0)
  for (const fn of [undefined, runner, () => ({}), async () => { throw Error() }]) {
    assert.equal(verifyFlight(contract, { authorized: true, runner: fn }).status, 'blocked')
  }
  assert.equal(calls, 1)
  assert.throws(() => verifyFlight({ ...contract, cases: [] }), TypeError)
})
