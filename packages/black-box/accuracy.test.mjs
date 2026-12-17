import test from 'node:test'
import assert from 'node:assert/strict'
import { scoreAttempts } from './accuracy.mjs'

test('coverage uses all assignments; accuracy uses attempts only', () => {
  assert.deepEqual(scoreAttempts(['correct', 'abstain', 'wrong', 'correct']), {
    total: 4, attempted: 3, correct: 2, wrong: 1, abstained: 1,
    coverage: 3 / 4, attemptedAccuracy: 2 / 3
  })
})

test('no attempts remains distinct from zero correct after serialization', () => {
  const none = JSON.parse(JSON.stringify(scoreAttempts(['abstain', 'abstain'])))
  assert.equal(none.coverage, 0)
  assert.equal(none.attemptedAccuracy, null)
  assert.equal(scoreAttempts(['wrong']).attemptedAccuracy, 0)
})

test('missing results and transport failures cannot count as abstentions', () => {
  for (const invalid of [[], Array(1), ['correct', 'timeout'], [null]]) {
    assert.throws(() => scoreAttempts(invalid), TypeError)
  }
})
