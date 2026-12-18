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

test('the tracked project has one open primary obligation per path', async () => {
  const { execFileSync } = await import('node:child_process')
  const { readFileSync } = await import('node:fs')
  const files = execFileSync('git', ['ls-files', '-z'], {
    cwd: new URL('../', import.meta.url), encoding: 'utf8'
  }).split('\0').filter(Boolean)
  const groups = JSON.parse(readFileSync(new URL('paths.json', import.meta.url), 'utf8'))
  const rows = inventory(files, groups)
  assert.equal(rows.length, files.length)
  assert.ok(rows.every(row => row.status === 'open'))
  const omitted = structuredClone(groups)
  Object.values(omitted).find(paths => paths.length).pop()
  assert.throws(() => inventory(files, omitted), /missing/)
})
