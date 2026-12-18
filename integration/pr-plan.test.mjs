import test from 'node:test'
import assert from 'node:assert/strict'
import { planPullRequest } from './pr-plan.mjs'

const pins = { repository: 'example/fixture', number: 3, head: 'a'.repeat(40), threshold: 10 }
const pr = { state: 'open', number: 3, base: { repo: { full_name: pins.repository } },
  head: { sha: pins.head }, additions: 7, deletions: 3, body: 'merge', threshold: 99 }

test('retain source values, ignore payload policy and text, include deletions at boundary', () => {
  assert.deepEqual(planPullRequest(pr, pins), { ...pins, source: 'github-rest',
    additions: 7, deletions: 3, depth: 'deep', reasons: ['pr', 'threshold'], status: 'Not run' })
  const below = planPullRequest({ ...pr, deletions: 2 }, pins)
  assert.equal(below.depth, 'standard')
  assert.deepEqual(below.reasons, ['pr'])
})

test('reject drift, missing counts, overflow and invalid policy', () => {
  for (const change of [{ state: 'closed' }, { number: 4 }, { head: { sha: 'b'.repeat(40) } },
    { base: { repo: { full_name: 'other/fixture' } } }, { additions: undefined },
    { deletions: -1 }, { additions: Number.MAX_SAFE_INTEGER }, { additions: '7' }])
    assert.throws(() => planPullRequest({ ...pr, ...change }, pins), TypeError)
  assert.throws(() => planPullRequest(pr, { ...pins, threshold: 0 }), /threshold/)
})
