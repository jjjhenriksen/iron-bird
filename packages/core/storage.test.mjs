import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { memoryStore, sqliteStore } from './storage.mjs'

const first = { schemaVersion: 1, projectId: 'lab', id: 'trial', revision: 1, name: 'Arm',
  claims: [], dependencies: [], evidence: [],
  configurations: [{ schemaVersion: 1, projectId: 'lab', id: 'build', revision: 'B',
    specimenId: 'S1', designRevision: 'B', asBuilt: 'B', conditions: '20 C' }] }
const next = { ...first, revision: 2, name: 'Arm B' }

function database(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ib-store-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'trial.db')
}

function exercise(store) {
  const read = () => store.read('lab', 'trial')
  try {
    assert.equal(read(), null)
    assert.equal(store.write(first, 0), 1)
    const saved = read()
    assert.deepEqual(saved, first)
    read().configurations[0].revision = 'C'
    assert.deepEqual(read(), first)
    assert.equal(store.read('other', 'trial'), null)
    assert.equal(store.write(next, 1), 2)
    assert.throws(() => store.write(first, 0), /Stale/)
    assert.throws(() => store.write({ ...next, name: 'Late' }, 1), /Stale/)
    assert.throws(() => store.write({ ...next, revision: 4 }, 2), /numeric/)
    assert.deepEqual(read(), next)
    return [saved, read()]
  } finally {
    store.close()
    assert.throws(read, /Closed/)
  }
}

test('memory and SQLite return identical manifests and reject stale edits', t => {
  assert.deepEqual(exercise(memoryStore()), exercise(sqliteStore(database(t))))
})

test('second SQLite connection cannot overwrite winner; reopen preserves it', t => {
  const file = database(t)
  const a = sqliteStore(file)
  const b = sqliteStore(file)
  try {
    a.write(first, 0)
    const base = b.read('lab', 'trial')
    a.write(next, 1)
    assert.throws(() => b.write({ ...base, revision: 2 }, base.revision), /Stale/)
  } finally { a.close(); b.close() }
  const reopened = sqliteStore(file)
  try { assert.deepEqual(reopened.read('lab', 'trial'), next) }
  finally { reopened.close() }
})
