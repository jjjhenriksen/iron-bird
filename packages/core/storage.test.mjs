import { execFileSync, spawnSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { memoryStore, sqliteProjectReader, sqlitePairLookup, sqliteNameLookup, sqliteStore } from './storage.mjs'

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

import { inspectionContract, inspect } from '../proof/index.mjs'

function samplePair(revision) {
  const scope = { specimenId: 'S1', designRevision: 'B', asBuilt: 'B',
    conditions: '20 C', dimension: 'width' }
  const contract = inspectionContract('lab', revision, { ...scope, nominal: 10, tolerance: 0.05 })
  const proof = inspect(contract, { ...scope, schemaVersion: 1, id: 'reading', projectId: 'lab',
    revision, source: 'bench', author: 'fixture', recordedAt: '2026-12-01T12:00Z', unit: 'mm',
    value: revision === 1 ? 10 : 11, expandedUncertainty: 0.01 })
  const criterion = { schemaVersion: 1, projectId: 'lab', id: contract.id, revision,
    quantity: 'absolute width deviation from 10 mm', condition: '20 C',
    unit: 'mm', method: 'inspection', comparator: '<=', limit: 0.05 }
  return { criterion, proof }
}

function writeProcess(file, manifest, pair, interrupt = false) {
  const script = `
    import { sqliteStore } from './storage.mjs'
    import { DatabaseSync } from 'node:sqlite'
    const store = sqliteStore(process.argv[1])
    const args = JSON.parse(process.argv[2])
    if (process.argv[3] === 'true') {
      // Only this child exits, after the new row is visible inside the transaction.
      const exec = DatabaseSync.prototype.exec
      DatabaseSync.prototype.exec = function(sql) {
        if (sql === 'COMMIT' && this.isTransaction &&
            this.prepare('SELECT 1 FROM ib_pairs WHERE rev = ?').get(args[0].revision))
          process.exit(73)
        return exec.call(this, sql)
      }
    }
    store.write(...args)
    store.close()
  `
  const args = [manifest, manifest.revision - 1, responsibility(manifest.revision)]
  if (pair !== undefined) args.push(pair)
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script, file,
    JSON.stringify(args), String(interrupt)], { cwd: import.meta.dirname })
  assert.equal(child.status, interrupt ? 73 : 0, String(child.stderr))
}

function reopen(file, revision) {
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { sqliteStore } from './storage.mjs'
    const store = sqliteStore(process.argv[1])
    const [project, id, rev, criterion] = JSON.parse(process.argv[2])
    console.log(JSON.stringify({
      head: store.readProject(project, id), events: store.events(project),
      pair: store.readPair(project, id, rev, criterion)
    }))
    store.close()
  `, file, JSON.stringify(['lab', 'trial', revision, 'CR-002'])], { cwd: import.meta.dirname }))
}

test('fresh readers recover exact criterion and Proof pins, never latest by default', t => {
  const file = database(t)
  const a = samplePair(1), b = samplePair(2)
  assert.deepEqual([a.proof.status, b.proof.status], ['accepted', 'rejected'])
  writeProcess(file, first, a)
  const before = reopen(file, 1)
  assert.deepEqual(before.pair, a)
  const store = sqliteStore(file)
  try {
    for (const change of [{ projectId: 'other' }, { revision: 1 }, { id: 'other' }]) {
      for (const pair of [
        { ...b, criterion: { ...b.criterion, ...change } },
        { ...b, proof: { ...b.proof, contract: { ...b.proof.contract, ...change } } }
      ]) assert.throws(() => store.write(next, 1, undefined, pair), /pins/)
    }
    for (const change of [{ contractId: 'other' }, { contractRevision: 1 },
      { revision: 1 }, { projectId: 'other' }])
      assert.throws(() => store.write(next, 1, undefined,
        { ...b, proof: { ...b.proof, ...change } }), /pins/)
    assert.deepEqual(reopen(file, 1), before)
    writeProcess(file, next, b)
    const after = reopen(file, 2)
    assert.deepEqual(after.pair, b)
    assert.deepEqual(reopen(file, 1).pair, a)
    assert.throws(() => store.write(next, 1, undefined, samplePair(2)), /Stale/)
    assert.deepEqual(reopen(file, 2), after)
    assert.equal(store.readPair('other', 'trial', 2, 'CR-002'), null)
    assert.equal(store.readPair('lab', 'trial', 2, 'other'), null)
    assert.equal(reopen(file, 3).pair, null)
  } finally { store.close() }
})

test('exit before commit leaves no pair, event or head change on create or replacement', t => {
  const file = database(t)
  const a = samplePair(1)
  writeProcess(file, first, a, true)
  assert.deepEqual(reopen(file, 1), { head: null, events: [], pair: null })
  writeProcess(file, first, a)
  writeProcess(file, next, samplePair(2), true)
  const head = { manifest: first, responsibility: responsibility(1) }
  assert.deepEqual(reopen(file, 1), { head, events: [{ sequence: 1, ...head }], pair: a })
  assert.equal(reopen(file, 2).pair, null)
})

test('fresh name lookup uses only current heads in the host scope and never writes', t => {
  const file = database(t)
  const demo = { ...first, name: 'Demo A' }
  writeProcess(file, demo, samplePair(1))
  const fresh = () => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { sqliteNameLookup } from './storage.mjs'
    console.log(JSON.stringify(sqliteNameLookup(process.argv[1], ['lab'])('Demo A')))
  `, file], { cwd: import.meta.dirname }))
  const pins = { projectId: 'lab', snapshotId: 'trial', revision: 1 }
  const before = readFileSync(file)
  assert.deepEqual(fresh(), pins)
  assert.deepEqual(readFileSync(file), before) // includes event, plan and Proof pair

  const scope = ['lab']
  const lookup = sqliteNameLookup(file, scope)
  scope.push('other')
  const store = sqliteStore(file)
  try {
    store.write({ ...demo, projectId: 'other', configurations: [
      { ...demo.configurations[0], projectId: 'other' }] }, 0)
    assert.deepEqual(lookup('Demo A'), pins)
    const second = { ...demo, id: 'second' }
    store.write(second, 0)
    assert.deepEqual(fresh(), { status: 'ambiguous' })
    store.write({ ...second, revision: 2, name: 'Demo B' }, 1)
  } finally {
    store.close()
  }
  const afterRename = readFileSync(file)
  assert.deepEqual(fresh(), pins)
  assert.deepEqual(lookup('Demo B'), { ...pins, snapshotId: 'second', revision: 2 })
  assert.equal(sqliteNameLookup(file, ['other'])('Demo B'), null)
  for (const name of ['demo A', 'Demo A ', 'Demo', 'missing']) assert.equal(lookup(name), null)
  assert.deepEqual(readFileSync(file), afterRename)
})

test('name lookup fails closed on missing scope, missing file or inconsistent pins', t => {
  const file = database(t)
  for (const scope of [undefined, [], [' '], 'lab', ['lab', null]])
    assert.throws(() => sqliteNameLookup(file, scope), /scope/)
  const lookup = sqliteNameLookup(file, ['lab'])
  for (const name of [undefined, ' ', { name: 'Arm', projectId: 'lab' }])
    assert.throws(() => lookup(name), /name/)
  assert.throws(() => lookup('Arm'))
  assert.equal(existsSync(file), false)
  writeProcess(file, first, samplePair(1))
  const db = new DatabaseSync(file)
  try {
    db.exec('UPDATE ib_heads SET rev = 2')
    assert.throws(() => lookup('Arm'), /Invalid project head/)
    db.prepare('UPDATE ib_heads SET rev = 1, k = ?').run(JSON.stringify(['lab', 'wrong']))
    assert.throws(() => lookup('Arm'), /Invalid project head/)
  } finally {
    db.close()
  }
})

function files(file) {
  const dir = dirname(file)
  return readdirSync(dir).sort().map(name => [name, readFileSync(join(dir, name))])
}

test('fresh scoped pair lookup returns only the exact inconclusive revision', t => {
  const file = database(t)
  const pair = samplePair(2)
  pair.proof = inspect(pair.proof.contract, { ...pair.proof.observation, value: 10.05 })
  assert.equal(pair.proof.status, 'inconclusive')
  writeProcess(file, first)
  writeProcess(file, next, pair)
  writeProcess(file, { ...next, revision: 3 })
  const before = files(file)
  for (const revision of [1, 2, 3]) {
    const result = execFileSync(process.execPath, ['--input-type=module', '-e', `
      import { sqlitePairLookup } from './storage.mjs'
      const lookup = sqlitePairLookup(process.argv[1], ['lab'])
      console.log(JSON.stringify(lookup('lab', 'trial', Number(process.argv[2]))))
    `, file, String(revision)], { cwd: import.meta.dirname })
    assert.deepEqual(JSON.parse(result), revision === 2 ? pair : null)
    assert.deepEqual(files(file), before)
  }
  const scope = ['other']
  const foreign = sqlitePairLookup(file, scope)
  scope.push('lab')
  assert.equal(foreign('lab', 'trial', 2), null)
  const lookup = sqlitePairLookup(file, ['lab'])
  assert.equal(lookup('lab', 'other', 2), null)
  for (const invalid of [0, -1, 1.5, '2', undefined, Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => lookup('lab', 'trial', invalid), /exact/)
  assert.deepEqual(files(file), before)
})

test('pair lookup refuses missing storage or malformed pins without leaking records', t => {
  const file = database(t)
  for (const ids of [undefined, [], [''], ['lab', null], ['lab', 'lab']])
    assert.throws(() => sqlitePairLookup(file, ids), /scope/)
  const lookup = sqlitePairLookup(file, ['lab'])
  const refuse = () => {
    const before = files(file)
    assert.throws(() => lookup('lab', 'trial', 1), error =>
      error.message === 'Cannot verify the stored pair. Ask the host to check the private rollback-journal database.')
    assert.deepEqual(files(file), before)
  }
  refuse()
  assert.equal(existsSync(file), false)
  writeProcess(file, first, samplePair(1))
  for (const sql of [
    "UPDATE ib_pairs SET payload=json_set(payload,'$.proof.observation.projectId','secret')",
    "UPDATE ib_pairs SET payload=json_set(payload,'$.criterion.projectId','secret')",
    "UPDATE ib_pairs SET payload='secret'"
  ]) {
    const db = new DatabaseSync(file)
    try { db.exec(sql) } finally { db.close() }
    refuse()
  }
})

test('pair lookup refuses WAL without sidecar creation or mutation', t => {
  const file = database(t)
  writeProcess(file, first, samplePair(1))
  const db = new DatabaseSync(file)
  const check = () => {
    const before = files(file)
    assert.throws(() => sqlitePairLookup(file, ['lab'])('lab', 'trial', 1), /rollback-journal/)
    assert.deepEqual(files(file), before)
  }
  try {
    db.exec('PRAGMA journal_mode=WAL; BEGIN IMMEDIATE')
    assert.ok(existsSync(file + '-wal'))
    check()
    db.exec('ROLLBACK')
  } finally { db.close() }
  assert.ok(!existsSync(file + '-wal'))
  check()
})

test('pair lookup retains a same-process SQLite writer lock', t => {
  const file = database(t)
  const pair = samplePair(1)
  writeProcess(file, first, pair)
  const probe = () => execFileSync(process.execPath, ['-e', `
    const db = new (require('node:sqlite').DatabaseSync)(process.argv[1])
    try { db.exec('BEGIN IMMEDIATE; ROLLBACK'); console.log('free') }
    catch (e) { console.log(e.message) }
    finally { db.close() }
  `, file], { encoding: 'utf8' }).trim()
  const db = new DatabaseSync(file)
  try {
    db.exec('BEGIN IMMEDIATE')
    assert.match(probe(), /locked/)
    assert.deepEqual(sqlitePairLookup(file, ['lab'])('lab', 'trial', 1), pair)
    assert.match(probe(), /locked/)
    db.exec('ROLLBACK')
    assert.equal(probe(), 'free')
  } finally { db.close() }
})

test('scoped lookup checks each observation independently before disclosure', t => {
  const file = database(t)
  const pair = samplePair(2)
  pair.proof = inspect(pair.proof.contract, { ...pair.proof.observation, value: 10.05 })
  writeProcess(file, first)
  writeProcess(file, next, pair)
  const lookup = sqlitePairLookup(file, ['lab'])
  function replace(proof) {
    const db = new DatabaseSync(file)
    try {
      db.prepare('UPDATE ib_pairs SET payload=? WHERE rev=2').run(JSON.stringify({ ...pair, proof }))
    } finally { db.close() }
    return files(file)
  }
  const reading = pair.proof.observation
  for (const observation of [undefined, null, ...[
    { schemaVersion: 999 }, { value: 'secret' }, { value: null },
    { expandedUncertainty: -1 }, { expandedUncertainty: '0' },
    { expandedUncertainty: undefined }, { revision: 1 }, { id: '' },
    { specimenId: 'foreign' }, { unit: 'foreign' }, { source: '' }
  ].map(change => ({ ...reading, ...change }))]) {
    const before = replace({ ...pair.proof, observation })
    assert.throws(() => lookup('lab', 'trial', 2), {
      message: 'Cannot verify the stored pair. Ask the host to check the private rollback-journal database.'
    })
    assert.deepEqual(files(file), before)
  }
  const blocked = inspect(pair.proof.contract)
  const before = replace(blocked)
  assert.deepEqual(lookup('lab', 'trial', 2), { ...pair, proof: blocked })
  assert.deepEqual(files(file), before)
})
function persisted(file) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    return {
      schema: db.prepare('SELECT * FROM sqlite_schema ORDER BY name').all(),
      heads: db.prepare('SELECT * FROM ib_heads ORDER BY k').all(),
      events: db.prepare('SELECT * FROM ib_project_events ORDER BY seq').all(),
      bytes: readFileSync(file)
    }
  } finally { db.close() }
}

for (const [kind, change] of Object.entries({
  clean: null, stale: null,
  missing: 'DELETE FROM ib_project_events WHERE seq=1',
  altered: "UPDATE ib_project_events SET body=json_set(body,'$.name','Other') WHERE seq=4",
  foreign: "UPDATE ib_project_events SET project=json_quote('other') WHERE seq=1",
  duplicate: 'INSERT INTO ib_project_events(project,body) SELECT project,body FROM ib_project_events WHERE seq=4',
  reordered: 'UPDATE ib_project_events SET seq=5 WHERE seq=1',
  gap: "UPDATE ib_project_events SET body=json_set(body,'$.revision',3) WHERE seq=1",
  identity: "UPDATE ib_project_events SET body=json_set(body,'$.id','wrong') WHERE seq=1",
  orphan: "DELETE FROM ib_heads WHERE k=json_array('lab','trial')"
})) {
  test('SQLite interleaved snapshot history: ' + kind, t => {
    const file = database(t)
    const store = sqliteStore(file)
    try {
      store.write(first, 0)
      store.write({ ...first, id: 'other' }, 0)
      store.write({ ...first, projectId: 'other', configurations: [
        { ...first.configurations[0], projectId: 'other' }] }, 0)
      store.write(next, 1)
      if (change) {
        const db = new DatabaseSync(file)
        try { assert.equal(db.prepare(change).run().changes, 1) } finally { db.close() }
      }
      const before = persisted(file)
      const expected = kind === 'orphan' ? 0 : kind === 'stale' ? 1 : 2
      const save = () => store.write({ ...next, revision: expected + 1 }, expected)
      if (kind === 'clean') {
        assert.equal(save(), 3)
        assert.deepEqual(store.events('lab').map(e => e.manifest.revision), [1, 1, 2, 3])
      } else {
        assert.throws(save, kind === 'stale' ? /Stale revision/ : /history.*restore/i)
        assert.deepEqual(persisted(file), before)
      }
    } finally { store.close() }
  })
}

test('private Project reader preserves exact pins and never initializes storage', t => {
  const file = database(t)
  const dir = dirname(file)
  const read = sqliteProjectReader(file, ['lab'])
  const unavailable = /Ask the host to check/
  assert.throws(() => read('lab', 'trial'), unavailable)
  assert.deepEqual(readdirSync(dir), [])
  const incompatible = new DatabaseSync(file)
  incompatible.exec('CREATE TABLE unrelated (id INTEGER)')
  incompatible.close()
  const original = readFileSync(file)
  assert.throws(() => read('lab', 'trial'), unavailable)
  assert.deepEqual(readFileSync(file), original)

  const store = sqliteStore(file)
  const responsibility = { projectId: 'lab', snapshotId: 'trial', revision: 2,
    scope: 'Arm', assemblies: [{ assemblyId: 'arm', owner: 'Reviewer' }] }
  store.write(first, 0)
  store.write(next, 1, responsibility)
  store.close()
  const before = readFileSync(file)
  const source = new URL('./storage.mjs', import.meta.url).href
  const out = execFileSync(process.execPath, ['--input-type=module', '-e',
    `import { sqliteProjectReader } from ${JSON.stringify(source)};
     console.log(JSON.stringify(sqliteProjectReader(process.argv[1], ['lab'])('lab', 'trial', 2)))`, file])
  assert.deepEqual(JSON.parse(out), { manifest: next, responsibility })
  assert.deepEqual(read('lab', 'trial'), { manifest: next, responsibility })
  assert.equal(read('lab', 'trial', 1), null)
  assert.equal(read('lab', 'missing', 2), null)
  assert.equal(read('other', 'trial', 2), null)
  assert.deepEqual(readFileSync(file), before)
  assert.deepEqual(readdirSync(dir), ['trial.db'])

  const partial = new DatabaseSync(file)
  partial.exec('DROP TABLE ib_responsibilities')
  partial.close()
  const damaged = readFileSync(file)
  assert.throws(() => read('lab', 'trial'), unavailable)
  assert.deepEqual(readFileSync(file), damaged)
  assert.deepEqual(readdirSync(dir), ['trial.db'])
})
