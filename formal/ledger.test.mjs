import test from 'node:test'
import assert from 'node:assert/strict'
import { inventory } from './ledger.mjs'

test('a mapped path is still open; a new neighboring module fails', () => {
  const file = 'packages/core/index.mjs'
  const groups = { 'References stay pinned': [file] }
  assert.deepEqual(inventory([file], groups), [
    { path: file, property: 'References stay pinned', status: 'open' }
  ])
  assert.throws(() => inventory([file, 'packages/core/new.mjs'], groups), /missing.*new\.mjs/)
  assert.throws(() => inventory([], groups), /stale.*index\.mjs/)
  assert.throws(() => inventory([file], { ...groups, other: [file] }), /Duplicate/)
})
