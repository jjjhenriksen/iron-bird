import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { inventory, snapshot } from './rights.mjs'

test('inventory matches every pinned path and blob, not just file counts', () => {
  const report = snapshot()
  const expected = execFileSync('git', ['ls-tree', '-rz', '--format=%(objectname)%x09%(path)', report.revision],
    { encoding: 'utf8', cwd: new URL('../', import.meta.url) })
  function verify(rows) {
    if (rows.map(row => row.blob + '\t' + row.path + '\0').join('') !== expected)
      throw Error('Inventory mismatch')
  }
  verify(report.assets)
  assert.throws(() => verify(report.assets.slice(1)), /Inventory mismatch/)
  assert.throws(() => verify(report.assets.map((r, i) => i ? r : { ...r, blob: 'changed' })), /Inventory mismatch/)
  assert.ok(report.assets.every(r => r.source && r.obligation && r.rights === 'unresolved'))
  assert.equal(report.redistribution, 'blocked')
})

test('unrecognized assets and reproducible artwork cannot grant permission', () => {
  const report = inventory('fixture', [
    { path: 'new.bin', blob: 'a' }, { path: 'docs/brand-kit/assets/bird-print.svg', blob: 'b' }
  ])
  assert.match(report.assets[0].source, /Unclassified/)
  assert.match(report.assets[1].obligation, /artwork/)
  assert.equal(report.redistribution, 'blocked')
  assert.throws(() => inventory('fixture', []), /Empty inventory/)
})
