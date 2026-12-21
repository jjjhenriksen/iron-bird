import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { compareArchive, pinArchiveFile } from './archive-compare.mjs'

const projectId = 'synthetic-span'
const event = (id, type, text, data) => ({
  schemaVersion: 1, projectId, revision: 1, id, type, actor: 'reviewer',
  source: 'synthetic worksheet', timestamp: '2026-12-20T10:00Z', payload: { text, ...data }
})
const finding = event('F', 'finding', 'Load too high', { injected: false })
const challenge = event('C', 'challenge', 'Check the units', { findingId: 'F' })
const dissent = event('D1', 'dissent', 'Keep the limit ± 1 N', { findingId: 'F' })
const recheck = { ...event('R', 'evidence', 'New reading', {
  findingId: 'F', result: { value: 4, unit: 'N' }
}), revision: 2 }
const plan = [finding, challenge, dissent, recheck]
const request = { projectId, events: plan }
const blocked = { match: false }

function save(path, events) {
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { openBlackBox } from './index.mjs'
    const box = openBlackBox({ path: process.argv[1] })
    try { box.importJSON(process.argv[2]) } finally { box.close() }
  `, path, JSON.stringify(events)], { cwd: import.meta.dirname })
}

test('after writer exit only exact project history returns dissent once', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'archive-'))
  const path = join(dir.path, 'saved.db')
  save(path, plan)
  const host = { path, projectId, fileIdentity: pinArchiveFile(path) }
  save(path, [{ ...finding, projectId: 'other' }])
  const before = readFileSync(path)
  const check = events => compareArchive(host, { projectId, events })
  assert.deepEqual(check(plan), { match: true, dissent: [dissent] })
  for (const events of [
    [], plan.slice(0, 3), [finding, challenge, recheck], [finding, dissent, challenge, recheck],
    [...plan, dissent], [dissent], ...[
      d => { d[2].payload.text = 'Withdrawn' }, d => { d[2].payload.findingId = 'absent' },
      d => { d[2].id = 'D2' }, d => { d[2].actor = 'other' }, d => { d[2].projectId = 'other' },
      d => { d[3].revision = '2' }, d => { d[3].payload.result.value = 5 }
    ].map(change => { const copy = structuredClone(plan); change(copy); return copy })
  ]) assert.deepEqual(check(events), blocked)
  for (const input of [null, {}, { ...request, path }, { ...request, projectId: 'other' },
    { ...request, approved: true }]) assert.deepEqual(compareArchive(host, input), blocked)
  assert.deepEqual(compareArchive({ ...host, projectId: 'other' }, request), blocked)
  assert.deepEqual(readFileSync(path), before)
})

test('matching a saved prefix is not proof that the planned recheck ran', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'prefix-'))
  const host = { projectId, path: join(dir.path, 'prefix.db') }
  const events = plan.slice(0, 3)
  save(host.path, events)
  host.fileIdentity = pinArchiveFile(host.path)
  assert.deepEqual(compareArchive(host, { projectId, events }), { match: true, dissent: [dissent] })
  assert.deepEqual(compareArchive(host, request), blocked)
})

test('unavailable or invalid archives disclose nothing and are not created or repaired', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'invalid-'))
  const path = join(dir.path, 'absent.db')
  const host = { path, projectId }
  assert.deepEqual(compareArchive(host, request), blocked)
  assert.deepEqual(readdirSync(dir.path), [])
  writeFileSync(path, 'not SQLite')
  host.fileIdentity = pinArchiveFile(path)
  assert.deepEqual(compareArchive(host, request), blocked)
  assert.equal(readFileSync(path, 'utf8'), 'not SQLite')
  for (const [i, events] of [[], [dissent], [finding, dissent, dissent],
    [finding, { ...dissent, projectId: 'other' }], plan].entries()) {
    const file = join(dir.path, i + '.db')
    const db = new DatabaseSync(file)
    db.exec('CREATE TABLE black_box(seq INTEGER PRIMARY KEY, project TEXT, event_id TEXT, body TEXT)')
    const put = db.prepare('INSERT INTO black_box(project,event_id,body) VALUES (?,?,?)')
    for (const row of events) put.run(projectId, events === plan ? 'wrong' : row.id, JSON.stringify(row))
    db.close()
    const before = readFileSync(file)
    assert.deepEqual(compareArchive({ path: file, projectId, fileIdentity: pinArchiveFile(file) }, { projectId, events }), blocked)
    assert.deepEqual(readFileSync(file), before)
  }
})

test('host pin survives process restart and refuses a twin at either pathname', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'archive-identity-'))
  const path = join(dir.path, 'saved.db')
  const twin = join(dir.path, 'twin.db')
  save(path, plan)
  save(twin, plan)
  const fileIdentity = pinArchiveFile(path)
  assert.ok(fileIdentity)
  const host = { path, projectId, fileIdentity }
  assert.deepEqual(readFileSync(path), readFileSync(twin))
  const reopen = (selected, input = request) => JSON.parse(execFileSync(process.execPath,
    ['--input-type=module', '-e', `
      import { compareArchive } from './archive-compare.mjs'
      const [host, request] = process.argv.slice(1).map(JSON.parse)
      console.log(JSON.stringify(compareArchive(host, request)))
    `, JSON.stringify(selected), JSON.stringify(input)], { cwd: import.meta.dirname, encoding: 'utf8' }))
  assert.deepEqual(reopen(host), { match: true, dissent: [dissent] })
  assert.deepEqual(reopen({ path, projectId }), blocked)
  assert.deepEqual(reopen({ ...host, path: twin }), blocked)
  assert.deepEqual(reopen(host, { ...request, fileIdentity }), blocked)
  renameSync(path, join(dir.path, 'original.db'))
  renameSync(twin, path)
  const unchanged = readFileSync(path)
  assert.deepEqual(reopen(host), blocked)
  assert.deepEqual(readFileSync(path), unchanged)
})

test('refuses WAL before SQLite open and preserves directory and file bytes', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'archive-wal-'))
  const path = join(dir.path, 'saved.db')
  const files = () => readdirSync(dir.path).sort().map(name =>
    [name, readFileSync(join(dir.path, name))])
  save(path, plan)
  const host = { path, projectId, fileIdentity: pinArchiveFile(path) }
  const rollback = files()
  assert.deepEqual(compareArchive(host, request), { match: true, dissent: [dissent] })
  assert.deepEqual(files(), rollback)

  const writer = new DatabaseSync(path)
  try {
    assert.equal(writer.prepare('PRAGMA journal_mode=WAL').get().journal_mode, 'wal')
    writer.exec('CREATE TABLE sidecar_fixture (n INTEGER)')
    const live = files()
    assert.deepEqual(live.map(([name]) => name), ['saved.db', 'saved.db-shm', 'saved.db-wal'])
    assert.deepEqual(compareArchive(host, request), blocked)
    assert.deepEqual(files(), live)
  } finally {
    writer.close()
  }
  const closed = files()
  assert.deepEqual(closed.map(([name]) => name), ['saved.db'])
  assert.deepEqual([...closed[0][1].subarray(18, 20)], [2, 2])
  assert.deepEqual(compareArchive(host, request), blocked)
  assert.deepEqual(files(), closed)
})
