import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { checkCitations } from './citations.mjs'

const hash = s => createHash('sha256').update(s).digest('hex')
const table = '[[1,7],[2,7],[1,7],[1,8]]'
const pin = hash(table)
const check = pairs => checkCitations(table, pin, 1, JSON.stringify(pairs))

test('bind repeated measurements to distinct one-based source positions', () => {
  assert.deepEqual(check([[1,7],[3,7],[4,8]]), { pin, x:1, expectedCount:3, citedCount:3, matches:true })
  for (const pairs of [
    [[2,7],[3,7],[4,8]], [[1,7],[3,7],[5,8]], [[1,7],[1,7],[4,8]],
    [[3,7],[1,7],[4,8]], [[1,7],[4,8]], [[1,7],[3,7],[4,9]], []
  ]) assert.equal(check(pairs).matches, false)
})

test('reject stale snapshots and invalid evidence before comparing', () => {
  assert.throws(() => checkCitations(table + ' ', pin, 1, '[]'), /mismatch/)
  const bad = '[[1,7],[2,null]]'
  assert.throws(() => checkCitations(bad, hash(bad), 1, '[[1,7]]'), /table/)
  for (const value of ['{}','[[1.5,7]]','[[1,"7"]]','[[1,1e500]]','not JSON']) {
    assert.throws(() => checkCitations(table, pin, 1, value))
  }
})
