import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeManifest, upgradeSnapshot } from './index.mjs'
import { migrateSnapshot } from './migrate.mjs'

const legacy = { schemaVersion: 0, projectId: 'lab', id: 'snapshot', name: 'Trial', revision: 3,
  configurations: [{ schemaVersion: 1, projectId: 'lab', id: 'build', revision: 'B',
    specimenId: 'S1', designRevision: 'B', asBuilt: 'B', conditions: '20 C' }] }
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ib-migration-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'project.json')
  writeFileSync(file, JSON.stringify(legacy, null, 2))
  return { dir, file, read: () => readFileSync(file, 'utf8') }
}

test('second upgrade is a no-op with identical project and record pins', t => {
  const { file, read } = fixture(t)
  const expected = { ...legacy, schemaVersion: 1, claims: [], dependencies: [], evidence: [] }
  assert.deepEqual(migrateSnapshot(file), expected)
  const once = read()
  assert.deepEqual(decodeManifest(once), expected)
  assert.deepEqual(migrateSnapshot(file, assert.fail), expected)
  assert.equal(read(), once)
})

test('interrupt before rename leaves readable original and permits retry', t => {
  const { dir, file, read } = fixture(t)
  const original = read()
  assert.throws(() => migrateSnapshot(file, () => { throw Error('interrupted') }), /interrupted/)
  assert.equal(read(), original)
  assert.deepEqual(JSON.parse(read()), legacy)
  assert.deepEqual(readdirSync(dir), ['project.json'])
  assert.deepEqual(migrateSnapshot(file), upgradeSnapshot(original))
})

test('invalid versions and rounded revisions cannot commit', t => {
  const { file, read } = fixture(t)
  const original = read()
  for (const bad of [original.replace('"schemaVersion": 0', '"schemaVersion": 9'),
    original.replace('"schemaVersion": 0', '"schemaVersion": 1e-400'),
    original.replace('"revision": 3', '"revision": 3.0000000000000001')]) {
    writeFileSync(file, bad)
    assert.throws(() => migrateSnapshot(file))
    assert.equal(read(), bad)
  }
})

test('process exit after staging leaves original intact without finally', async t => {
  const { spawnSync } = await import('node:child_process')
  const { file, read } = fixture(t)
  const original = read()
  const child = spawnSync(process.execPath, ['--input-type=module', '-e',
    "import { migrateSnapshot } from './migrate.mjs'; migrateSnapshot(process.argv[1], () => process.exit(73))",
    file], { cwd: import.meta.dirname, timeout: 5000 })
  assert.equal(child.status, 73, String(child.stderr))
  assert.equal(read(), original)
  assert.deepEqual(migrateSnapshot(file), upgradeSnapshot(original))
})
