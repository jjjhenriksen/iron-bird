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
