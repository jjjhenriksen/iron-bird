import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveProfile } from './profile.mjs'
import { routeReviews, explainReviews } from './routing.mjs'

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

test('explain the final matching without private identities, cases or paths', t => {
  const both = candidate(t, 'private-both', policy.disciplines)
  const mech = candidate(t, 'private-mech', ['mechanical'], Array(3).fill('correct'))
  const result = explainReviews(policy, [both, mech])
  assert.equal(result.status, 'filled')
  assert.deepEqual(result.seats.map(s => s.evidence.judged), [3, 2])
  assert.equal(result.seats[0].assignedElsewhere, 1)
  assert.equal(result.seats[1].exclusions.unrated, 1)
  assert.match(result.seats[0].uncertainty, /unknown/)
  for (const secret of ['private-', 'mechanical0', 'set1', 'v1', both.path, mech.digest])
    assert.ok(!JSON.stringify(result).includes(secret))
})

test('explain vacancies and suppress partial results on private file errors', t => {
  const both = candidate(t, 'both', policy.disciplines)
  const pool = [both, { specialist: policy.author }, candidate(t, 'few', policy.disciplines,
    ['correct']), candidate(t, 'weak', policy.disciplines, ['correct', 'wrong'])]
  const result = explainReviews(policy, pool)
  assert.equal(result.status, 'incomplete')
  const vacant = result.seats[1]
  assert.equal(vacant.evidence, null)
  assert.match(vacant.reason, /elsewhere/)
  assert.deepEqual(vacant.exclusions, { author: 1, unrated: 0, sparse: 1, belowAccuracy: 1 })
  assert.match(explainReviews(policy, []).seats[0].reason, /No qualified/)
  assert.deepEqual(explainReviews(policy, [...pool, { ...both, path: both.path + '-private' }]),
    { synthetic: true, status: 'blocked', seats: [] })
})
