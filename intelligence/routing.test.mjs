import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveProfile } from './profile.mjs'
import { routeReviews } from './routing.mjs'

const policy = { author: 'writer', evaluation: 'set1', minimumN: 2, minimumAccuracy: 1,
  disciplines: ['mechanical', 'electrical'] }

function candidate(t, specialist, domains, outcomes = ['correct', 'correct']) {
  const dir = mkdtempSync(join(tmpdir(), 'routing-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'profile')
  const identity = { specialist, modelPin: 'v1', evaluation: 'set1' }
  const rows = domains.flatMap(discipline => outcomes.map((outcome, i) =>
    ({ id: discipline + i, discipline, confidence: 0.9, outcome })))
  return { ...identity, path, digest: saveProfile(path, identity, rows) }
}

test('reserve the only electrical reviewer even when listed first', t => {
  const both = candidate(t, 'both', policy.disciplines)
  const mech = candidate(t, 'mech', ['mechanical'])
  const { seats, unfilled } = routeReviews(policy, [both, mech])
  assert.deepEqual(seats.map(s => s.reviewer.specialist), ['mech', 'both'])
  assert.deepEqual(unfilled, [])
  assert.equal(seats[1].reviewer.digest, both.digest)
})

test('no fallback to author, duplicate, changed model, weak or sparse evidence', t => {
  const both = candidate(t, 'both', policy.disciplines)
  const pool = [both, both, candidate(t, 'writer', policy.disciplines),
    { ...candidate(t, 'changed', policy.disciplines), modelPin: 'v2' },
    candidate(t, 'weak', policy.disciplines, ['wrong', 'correct']),
    candidate(t, 'few', policy.disciplines, ['correct']), candidate(t, 'other', ['civil'])]
  const result = routeReviews(policy, pool)
  assert.deepEqual(result.unfilled, [1])
  assert.equal(result.seats[1].reviewer, null)
  assert.deepEqual(routeReviews({ ...policy, evaluation: 'set2' }, pool).unfilled, [0, 1])
  assert.throws(() => routeReviews(policy, [{ ...both, digest: 'bad' }]), /Changed/)
  assert.throws(() => routeReviews({ ...policy, minimumN: 0 }, pool), /policy/)
})
