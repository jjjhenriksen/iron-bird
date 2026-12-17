import test from 'node:test'
import assert from 'node:assert/strict'
import { assessForceBound } from './censored.mjs'

const limits = { minimumN:19, maximumN:21 }
const check = (relation, newtons) => assessForceBound({ relation, newtons }, limits)

test('a lower bound of 20 N does not establish the upper limit', () => {
  assert.deepEqual(check('>=', 20), {
    reading:{ relation:'>=', newtons:20 }, limits, minimum:'accepted', maximum:'inconclusive'
  })
})

test('include endpoints and reject only when the entire half-line violates a limit', () => {
  for (const [relation, n, minimum, maximum] of [
    ['>=',18,'inconclusive','inconclusive'],
    ['>=',19,'accepted','inconclusive'],
    ['>=',21,'accepted','inconclusive'],
    ['>=',22,'accepted','rejected'],
    ['<=',18,'rejected','accepted'],
    ['<=',19,'inconclusive','accepted'],
    ['<=',21,'inconclusive','accepted'],
    ['<=',22,'inconclusive','inconclusive']
  ]) {
    const result = check(relation, n)
    assert.deepEqual([result.minimum, result.maximum], [minimum, maximum])
  }
})

test('never round, coerce, or silently weaken a strict inequality', () => {
  for (const [relation, n] of [['>',20],['=',20],['>=','20'],['<=',20.1],['>=',Infinity]]) {
    assert.throws(() => check(relation, n), TypeError)
  }
  assert.throws(() => assessForceBound({ relation:'>=', newtons:20 },
    { minimumN:21, maximumN:19 }), TypeError)
})

test('signed bounds agree with possible readings on both sides of zero', () => {
  const values = [-2, -1, 0, 1, 2]
  // Include a witness beyond every limit in both directions.
  const witnesses = [-3, ...values, 3]
  for (const minimumN of values) for (const maximumN of values) {
    if (minimumN > maximumN) continue
    for (const newtons of values) for (const relation of ['>=', '<=']) {
      const possible = witnesses.filter(n => relation === '>=' ? n >= newtons : n <= newtons)
      const verdict = meets => possible.every(meets) ? 'accepted'
        : possible.some(meets) ? 'inconclusive' : 'rejected'
      const result = assessForceBound({ relation, newtons }, { minimumN, maximumN })
      assert.equal(result.minimum, verdict(n => n >= minimumN))
      assert.equal(result.maximum, verdict(n => n <= maximumN))
    }
  }
})
