import test from 'node:test'
import assert from 'node:assert/strict'
import { inventory, readObligations } from './ledger.mjs'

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
  const files = execFileSync('git', ['ls-files', '-z'], {
    cwd: new URL('../', import.meta.url), encoding: 'utf8'
  }).split('\0').filter(Boolean)
  const groups = readObligations(files)
  const rows = inventory(files, groups)
  assert.equal(rows.length, files.length)
  assert.ok(rows.every(row => row.status === 'open'))
  const omitted = structuredClone(groups)
  Object.values(omitted).find(paths => paths.length).pop()
  assert.throws(() => inventory(files, omitted), /missing/)
})

test('independent workstreams combine without hiding collisions or omissions', () => {
  const a = 'formal/obligations/a.json'
  const b = 'formal/obligations/b.json'
  const files = [a, b, 'a.mjs', 'b.mjs']
  const check = second => inventory(files, readObligations(files, path =>
    JSON.stringify(path === a ? { ledger: [a], shared: ['a.mjs'] } : second)))
  const valid = { ledger: [b], shared: ['b.mjs'] }
  assert.deepEqual(check(valid).map(row => row.property), ['shared', 'shared', 'ledger', 'ledger'])
  assert.throws(() => check({ ...valid, shared: ['b.mjs', 'a.mjs'] }), /Duplicate/)
  assert.throws(() => check({ ...valid, other: ['a.mjs'] }), /Duplicate/)
  assert.throws(() => check({ ledger: [b] }), /missing.*b\.mjs/)
  assert.throws(() => check({ ...valid, other: ['gone'] }), /stale.*gone/)
  assert.throws(() => check({ ...valid, other: 'bad' }), /Invalid obligation/)
  assert.throws(() => check([]), /Invalid obligation/)
})
