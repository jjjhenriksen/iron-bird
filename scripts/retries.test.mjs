import test from 'node:test'
import assert from 'node:assert/strict'
import { assessRetries } from './retries.mjs'

const id = 'fixture'
const pass = { status: 'passed' }
const fail = { status: 'failing', evidence: 'log-A' }
const active = { id, owner: 'team', expiresAt: 101 }
const check = (attempts, quarantine) => assessRetries({ id, attempts, quarantine }, 100)

test('retry success cannot erase the first failure', () => {
  const result = check([fail, pass, { ...fail, evidence: 'log-B' }, pass])
  assert.deepEqual(result, { id, status: 'failing', intermittent: true,
    firstFailure: { attempt: 1, evidence: 'log-A' }, exemption: 'none' })
  assert.equal(check([pass, fail]).firstFailure.attempt, 2)
  assert.equal(check([pass, pass]).status, 'passed')
})

test('only mixed outcomes qualify and expiry is exclusive', () => {
  const result = check([fail, pass], active)
  assert.equal(result.status, 'quarantined')
  assert.equal(result.firstFailure.evidence, 'log-A')
  assert.equal(check([fail, fail], active).status, 'failing')
  assert.equal(check([], active).status, 'blocked')
  for (const expiresAt of [99, 100]) {
    for (const runs of [[fail, pass], [pass]]) {
      const expired = check(runs, { ...active, expiresAt })
      assert.equal(expired.status, 'failing')
      assert.equal(expired.exemption, 'expired')
    }
  }
})

test('invalid exemptions and incomplete failure records are refused', () => {
  for (const patch of [{ owner: ' ' }, { owner: undefined }, { expiresAt: undefined },
    { expiresAt: '101' }, { id: 'other' }])
    assert.throws(() => check([fail, pass], { ...active, ...patch }), /Quarantine/)
  assert.throws(() => check([{ status: 'failing' }, pass]), /evidence/)
  assert.throws(() => check([pass, { status: 'skipped' }]), /Expected/)
})
