import test from 'node:test'
import assert from 'node:assert/strict'
import { openDesigns } from '../../packages/core/design-fork.mjs'
import { forkHistory, restore, root } from './fork.mjs'

test('both browser histories reproduce core A1 to B2 and keep A1 intact', () => {
  for (const limit of ['240', '300']) {
    const book = openDesigns([root])
    book.edit(book.fork(root, 'B'), 'Draft: retry limit ' + limit + ' ms.')
    assert.equal(forkHistory(limit), book.save())
    assert.deepEqual(openDesigns(JSON.parse(forkHistory(limit))).read(root), root)
    assert.match(restore(book.save()).checkride, /Not run/)
  }
})

test('reject unsupported choices and altered history', () => {
  assert.throws(() => forkHistory('0'))
  assert.throws(() => restore(forkHistory('240').replace('normal', 'altered')))
  assert.throws(() => restore(null))
})
