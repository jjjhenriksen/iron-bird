import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { rehearseUpgrade } from './upgrade.mjs'

const legacy = { schemaVersion: 0, projectId: 'rig', id: 'saved', revision: 3, name: 'Wing',
  configurations: [{ schemaVersion: 1, projectId: 'rig', id: 'build', revision: 'B',
    specimenId: 'S1', designRevision: 'B', asBuilt: 'B', conditions: '20 C' }] }
const bytes = JSON.stringify(legacy, null, 2)

function fixture(t, copy) {
  const dir = mkdtempSync(join(tmpdir(), 'saved-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const saved = join(dir, 'saved')
  const backup = join(dir, 'backup')
  writeFileSync(saved, bytes)
  writeFileSync(backup, copy)
  return { saved, backup }
}

test('recover exact prior schema and bytes after committed upgrade fails compatibility', t => {
  const { saved, backup } = fixture(t, bytes)
  const hash = createHash('sha256').update(bytes).digest('hex')
  assert.deepEqual(rehearseUpgrade(saved, backup), { synthetic: true, upgraded: 1,
    compatible: false, restored: 0, expected: hash, actual: hash })
  for (const file of [saved, backup]) assert.equal(readFileSync(file, 'utf8'), bytes)
})

test('reject another revision and even a reserialized backup without changing inputs', t => {
  for (const copy of [JSON.stringify({ ...legacy, revision: 2 }, null, 2), JSON.stringify(legacy)]) {
    const { saved, backup } = fixture(t, copy)
    assert.throws(() => rehearseUpgrade(saved, backup), /Backup mismatch/)
    assert.equal(readFileSync(saved, 'utf8'), bytes)
    assert.equal(readFileSync(backup, 'utf8'), copy)
  }
})

test('the project cannot be its own recovery copy', t => {
  const { saved } = fixture(t, bytes)
  assert.throws(() => rehearseUpgrade(saved, saved), /separate backup/)
})
