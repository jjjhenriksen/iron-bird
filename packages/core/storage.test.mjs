import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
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

test('SQLite project events survive process restarts without stale writes', t => {
  const file = database(t)
  function processRun(action) {
    const script = `
      import { sqliteStore } from './storage.mjs'
      import assert from 'node:assert/strict'
      const store = sqliteStore(process.argv[1])
      const first = JSON.parse(process.argv[2])
      const next = JSON.parse(process.argv[3])
      try { ${action} } finally { store.close() }
    `
    execFileSync(process.execPath, ['--input-type=module', '-e', script, file,
      JSON.stringify(first), JSON.stringify(next)], { cwd: import.meta.dirname })
  }
  processRun('store.write(first, 0)')
  processRun(`
    assert.deepEqual(store.read('lab', 'trial'), first)
    store.write({ ...first, id: 'other' }, 0)
    store.write(next, 1)
  `)
  processRun(`
    assert.throws(() => store.write({ ...next, name: 'Late' }, 1), /Stale revision/)
  `)
  processRun(`
    assert.deepEqual(store.read('lab', 'trial'), next)
    assert.deepEqual(store.events('lab'), [
      { sequence: 1, manifest: first },
      { sequence: 2, manifest: { ...first, id: 'other' } },
      { sequence: 3, manifest: next }
    ])
    assert.deepEqual(store.events('elsewhere'), [])
  `)
})

test('a rejected SQLite event rolls back the head', t => {
  const file = database(t)
  const store = sqliteStore(file)
  try {
    store.write(first, 0)
    const db = new DatabaseSync(file)
    try {
      db.exec(`CREATE TRIGGER reject_event BEFORE INSERT ON ib_project_events
        BEGIN SELECT RAISE(ABORT, 'event failed'); END`)
    } finally { db.close() }
    assert.throws(() => store.write(next, 1), /event failed/)
    assert.deepEqual(store.read('lab', 'trial'), first)
    assert.deepEqual(store.events('lab'), [{ sequence: 1, manifest: first }])
  } finally { store.close() }
  assert.throws(() => store.events('lab'), /Closed/)
})

function responsibility(revision) {
  return { projectId: 'lab', snapshotId: 'trial', revision, scope: 'Span ' + revision,
    assemblies: [{ assemblyId: 'deck', owner: 'Team ' + revision }] }
}

test('SQLite restores the exact responsibility at each revision across processes', t => {
  const file = database(t)
  for (const manifest of [first, next]) {
    execFileSync(process.execPath, ['--input-type=module', '-e', `
      import { sqliteStore } from './storage.mjs'
      const store = sqliteStore(process.argv[1])
      const snapshot = JSON.parse(process.argv[2])
      try { store.write(snapshot, snapshot.revision - 1, JSON.parse(process.argv[3])) }
      finally { store.close() }
    `, file, JSON.stringify(manifest), JSON.stringify(responsibility(manifest.revision))],
    { cwd: import.meta.dirname })
  }
  const store = sqliteStore(file)
  try {
    const current = () => store.readProject('lab', 'trial')
    const winner = { manifest: next, responsibility: responsibility(2) }
    assert.equal(store.readProject('other', 'trial'), null)
    assert.throws(() => store.write(next, 1, { ...responsibility(2), scope: 'late' }), /Stale/)
    current().responsibility.assemblies[0].owner = 'changed'
    assert.deepEqual(current(), winner)
    assert.deepEqual(store.read('lab', 'trial'), next)
    store.write({ ...next, revision: 3 }, 2)
    assert.deepEqual(current(), { manifest: { ...next, revision: 3 } })
    assert.deepEqual(store.events('lab'), [
      { sequence: 1, manifest: first, responsibility: responsibility(1) },
      { sequence: 2, ...winner },
      { sequence: 3, ...current() }
    ])
  } finally { store.close() }
})

test('wrong pins, invalid owners and failed plan insert never advance head or history', t => {
  const file = database(t)
  const store = sqliteStore(file)
  try {
    store.write(first, 0, responsibility(1))
    const plan = responsibility(2)
    for (const patch of [{ projectId: 'other' }, { snapshotId: 'other' }, { revision: 1 },
      { revision: '2' }, { scope: '' }, { assemblies: [] }, { approved: true },
      { assemblies: [...plan.assemblies, ...plan.assemblies] },
      { assemblies: [{ assemblyId: 'deck', owner: ' ' }] }])
      assert.throws(() => store.write(next, 1, { ...plan, ...patch }), TypeError)
    const db = new DatabaseSync(file)
    try {
      db.exec(`CREATE TRIGGER reject_plan BEFORE INSERT ON ib_responsibilities
        BEGIN SELECT RAISE(ABORT, 'plan failed'); END`)
    } finally { db.close() }
    assert.throws(() => store.write(next, 1, plan), /plan failed/)
  } finally { store.close() }
  const reopened = sqliteStore(file)
  try {
    const prior = { manifest: first, responsibility: responsibility(1) }
    assert.deepEqual(reopened.readProject('lab', 'trial'), prior)
    assert.deepEqual(reopened.events('lab'), [{ sequence: 1, ...prior }])
  } finally { reopened.close() }
})
