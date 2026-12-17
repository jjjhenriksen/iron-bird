import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewerSlots } from './slots.mjs'

test('two slots defer a third reviewer until exactly one release', () => {
  const acquire = reviewerSlots(2)
  const first = acquire('bench', 'a')
  assert.deepEqual(acquire('bench', 'a'), { status: 'active' })
  const second = acquire('bench', 'b')
  assert.equal(second.status, 'admitted')
  assert.deepEqual(acquire('bench', 'c'), { status: 'deferred' })
  assert.equal(acquire('other', 'a').status, 'admitted')
  assert.equal(first.complete(), true)
  assert.equal(acquire('bench', 'c').status, 'admitted')
  assert.equal(first.complete(), false)
  assert.equal(acquire('bench', 'd').status, 'deferred')
  assert.equal(second.complete(), true)
  assert.equal(acquire('bench', 'b').status, 'admitted')
  assert.equal(second.complete(), false)
  assert.equal(acquire('bench', 'd').status, 'deferred')
})

test('reject malformed limits and identities before admission', () => {
  for (const limit of [0, -1, 1.5, Infinity, '2']) assert.throws(() => reviewerSlots(limit), RangeError)
  const acquire = reviewerSlots(1)
  for (const key of ['', ' a', null, 1]) {
    assert.throws(() => acquire(key, 'a'), TypeError)
    assert.throws(() => acquire('bench', key), TypeError)
  }
  assert.equal(acquire('bench', 'a').status, 'admitted')
})

test('a stale completion cannot remove a recreated tenant', () => {
  const acquire = reviewerSlots(1)
  const old = acquire('bench', 'a')
  assert.equal(old.complete(), true)
  const replacement = acquire('bench', 'a')
  assert.equal(replacement.status, 'admitted')
  assert.equal(old.complete(), false)
  assert.equal(acquire('bench', 'b').status, 'deferred')
  assert.equal(replacement.complete(), true)
  assert.equal(acquire('bench', 'b').status, 'admitted')
})
