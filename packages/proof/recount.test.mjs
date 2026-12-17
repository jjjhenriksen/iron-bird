import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { recount } from './recount.mjs'

const hash = text => createHash('sha256').update(text).digest('hex')
const sample = '[[2,3],[2,4],[2,4],[2.0000000000000004,5]]'
const pin = hash(sample)

test('count rows, not distinct values or nearby coordinates', () => {
  assert.deepEqual(recount(sample, pin, 2, 2), { pin, x:2, claimed:2, observed:3, matches:false })
  assert.equal(recount(sample, pin, 2, 3).matches, true)
  assert.equal(recount(sample, pin, 9, 0).matches, true)
})

test('reject stale pins and malformed data even outside the selected group', () => {
  assert.throws(() => recount(sample + ' ', pin, 2, 3), /mismatch/)
  for (const text of ['[]','{}','[[2,3],[9,null]]','[[2,"3"]]','[[2,1e400]]','[[2]]','[[2,3,4]]']) {
    assert.throws(() => recount(text, hash(text), 2, 1), /observation/)
  }
  for (const [x,n] of [[NaN,1],['2',1],[2,-1],[2,1.5],[2,'3'],[2,2 ** 53]]) {
    assert.throws(() => recount(sample, pin, x, n), /coordinate or count/)
  }
})

test('never confirm a count by rounding distinct source coordinates together', () => {
  const check = text => recount(text, hash(text), 1, 2)
  assert.equal(check('[[1.0,2],[10e-1,3]]').matches, true)
  assert.throws(() => check('[[1,2],[1.00000000000000001,3]]'), /precision/)
  assert.throws(() => check('[[1,2],[1,1e-400]]'), /precision/)
})
