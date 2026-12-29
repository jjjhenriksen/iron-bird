import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { inspectionContract, inspect } from '../../packages/proof/index.mjs'

// The caller can echo
// the prior version as a conflict guard, never use it to select trusted scope.
const pins = { projectId: 'synthetic-demo-a', snapshotId: 'synthetic-trial' }
const scope = { specimenId: 'A1', designRevision: 'A', asBuilt: 'A', conditions: '20 C', dimension: 'width' }
const source = 'simulated dimensional inspection (synthetic bench)'
const method = 'simulated dimensional inspection'
const observation = { ...scope, id: 'synthetic-obs-1', source, author: 'fixture',
  recordedAt: '2026-12-21T12:00Z', unit: 'mm', value: 10.04, expandedUncertainty: 0.03 }
const request = { action: 'recordInspection', name: 'Demo A', expectedRevision: 1,
  criterionId: 'CR-002', observation }
const binding = { ...pins, expectedRevision: 1, scope: { ...scope, nominal: 10, tolerance: 0.05 },
  criterion: { quantity: 'absolute width deviation from 10 mm', condition: '20 C',
    method, unit: 'mm', comparator: '<=', limit: 0.05 } }
const worker = `
  import { readFileSync } from 'node:fs'
  import { DatabaseSync } from 'node:sqlite'
  import assert from 'node:assert/strict'
  const [database, ids, input, trusted, mode] = process.argv.slice(1)
  if (mode === 'after-begin') {
    const exec = DatabaseSync.prototype.exec
    DatabaseSync.prototype.exec = function (sql) {
      const result = exec.call(this, sql)
      if (sql === 'BEGIN IMMEDIATE') {
        assert.equal(this.isTransaction, true)
        // Preserve all visible pins and a consistent history, but change the
        // stored snapshot after any preflight check. Refusal must roll back.
        for (const table of ['ib_heads', 'ib_project_events'])
          assert.equal(this.prepare("UPDATE " + table + " SET body = body || ' '").run().changes, 1)
      }
      return result
    }
  }
  if (mode === 'before-commit' || mode === 'after-commit') {
    const exec = DatabaseSync.prototype.exec
    DatabaseSync.prototype.exec = function (sql) {
      if (sql !== 'COMMIT') return exec.call(this, sql)
      assert.equal(this.isTransaction, true)
      assert.equal(this.prepare('SELECT rev FROM ib_heads').get().rev, 2)
      assert.equal(this.prepare('SELECT count(*) AS n FROM ib_project_events').get().n, 2)
      assert.equal(this.prepare('SELECT rev FROM ib_pairs').get().rev, 2)
      if (mode === 'after-commit') exec.call(this, sql)
      process.exit(mode === 'before-commit' ? 81 : 82)
    }
  }
  const { openclaw } = JSON.parse(readFileSync('./package.json', 'utf8'))
  const { default: plugin } = await import(openclaw.extensions[0])
  let tool
  plugin.register({ pluginConfig: { database, projectIds: JSON.parse(ids), ...JSON.parse(trusted) },
    registerTool: registered => { tool = registered } })
  if (mode === 'schema') { console.log(JSON.stringify(tool.parameters)); process.exit(0) }
  try { console.log(JSON.stringify({ result: await tool.execute('synthetic', JSON.parse(input)) })) }
  catch (error) { console.log(JSON.stringify({ error: error.message })) }
`

function bench(t) {
  const root = mkdtempSync(join(tmpdir(), 'project-1082-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const pkg = join(root, 'project')
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./stub.mjs"}}')
  writeFileSync(join(sdk, 'stub.mjs'), 'export const definePluginEntry = entry => entry')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), pkg])
  const database = join(root, 'synthetic.sqlite')
  const host = {}
  const args = (input, ids = [pins.projectId], trusted = host, mode = '') =>
    ['--input-type=module', '-e', worker, database, JSON.stringify(ids), JSON.stringify(input), JSON.stringify(trusted), mode]
  const options = { cwd: pkg, encoding: 'utf8', stdio: 'pipe' }
  const call = (...input) => JSON.parse(execFileSync(process.execPath, args(...input), options))
  const cut = (mode, status) => {
    const child = spawnSync(process.execPath, args(request, undefined, undefined, mode), options)
    assert.equal(child.status, status, child.error?.message ?? child.stderr)
    assert.equal(child.stdout, '', 'no tool acknowledgement was sent')
  }
  const save = { action: 'save', name: request.name, revision: 0, ...pins }
  const created = call(save).result.details
  assert.equal(created.manifest.revision, 1)
  host.inspectionBinding = { ...binding, editToken: created.editToken }
  assert.deepEqual(call({ action: 'open', name: request.name }).result.details, { ...pins, revision: 1 })
  const state = () => {
    const db = new DatabaseSync(database, { readOnly: true })
    try {
      return Object.fromEntries(['ib_heads', 'ib_project_events', 'ib_pairs', 'ib_responsibilities']
        .map(name => [name, db.prepare('SELECT * FROM ' + name + ' ORDER BY rowid').all()]))
    } finally { db.close() }
  }
  const files = () => readdirSync(root).filter(name => name.startsWith('synthetic.sqlite')).sort()
    .map(name => [name, readFileSync(join(root, name))])
  assert.deepEqual(Object.values(state()).map(rows => rows.length), [1, 1, 0, 0])
  return { call, cut, save: { ...save, editToken: created.editToken }, state, files, database, pkg }
}

test('#1172 pending inspection refuses a swapped store and commits only on the original', t => {
  const a = bench(t)
  const b = bench(t)
  assert.deepEqual(a.state(), b.state())
  assert.notEqual(a.save.editToken, b.save.editToken)
  const original = a.files()
  const replacement = b.files()
  const parked = b.database + '.parked'
  renameSync(a.database, parked)
  renameSync(b.database, a.database)
  const refused = a.call(request)
  assert.deepEqual(Object.keys(refused), ['error'])
  assert.match(refused.error, /new inspection decision/)
  assert.doesNotMatch(refused.error, /synthetic|10\.04|inconclusive|[0-9a-f]{64}/)
  assert.deepEqual(a.files(), replacement)
  assert.deepEqual(readFileSync(parked), original[0][1])
  assert.deepEqual(Object.values(a.state()).map(rows => rows.length), [1, 1, 0, 0])
  renameSync(a.database, b.database)
  renameSync(parked, a.database)
  assert.deepEqual(a.files(), original)
  assert.equal(a.call(request).result.details.revision, 2)
  assert.deepEqual(Object.values(a.state()).map(rows => rows.length), [1, 2, 1, 0])
  assert.deepEqual(b.files(), replacement)
})

test('#1172 checks the original host token inside the pair transaction', t => {
  const { call, files, state, pkg, save } = bench(t)
  const schema = JSON.parse(readFileSync(join(pkg, 'openclaw.plugin.json'))).configSchema.properties.inspectionBinding
  assert.ok(schema.required.includes('editToken'))
  assert.equal(schema.properties.editToken.pattern, '^[0-9a-f]{64}$')
  const before = state()
  const bytes = files()
  for (const [input, trusted, mode, reason] of [
    [request, { inspectionBinding: binding }, '', /new inspection decision/],
    [request, { inspectionBinding: { ...binding, editToken: 'bad' } }, '', /new inspection decision/],
    [{ ...request, editToken: save.editToken }, undefined, '', /request fields/],
    [{ ...request, observation: { ...observation, editToken: save.editToken } }, undefined, '', /request fields/],
    [request, undefined, 'after-begin', /new inspection decision/]
  ]) {
    const refusal = call(input, undefined, trusted, mode)
    assert.deepEqual(Object.keys(refusal), ['error'])
    assert.match(refusal.error, reason)
    assert.deepEqual(state(), before)
    assert.deepEqual(files(), bytes)
  }
})

test('#1082 packaged recordInspection must atomically commit the computed pair', t => {
  const { call, state, files } = bench(t)
  const before = state()
  const bytes = files()
  // Oracle only: no Proof, criterion payload, verdict or database path sent to the tool.
  const contract = inspectionContract(pins.projectId, 2, { ...scope, nominal: 10, tolerance: 0.05 })
  const oracle = inspect(contract, { ...observation, method: binding.criterion.method, schemaVersion: 1, projectId: pins.projectId, revision: 2 })
  assert.equal(oracle.status, 'inconclusive')
  assert.deepEqual(oracle.interval, [10.01, 10.07])
  const response = call(request)
  if (response.error) {
    assert.deepEqual(state(), before)
    assert.deepEqual(files(), bytes)
    assert.fail('expected a bound v2 inspection; packaged tool refused without changes: ' + response.error)
  }
  assert.equal(response.result.details.revision, 2)
  assert.match(response.result.content[0].text, /inconclusive.*10\.04 ± 0\.03 mm/)
  const after = state()
  assert.deepEqual(Object.values(after).map(rows => rows.length), [1, 2, 1, 0])
  assert.deepEqual(after.ib_project_events[0], before.ib_project_events[0])
  const [pair] = after.ib_pairs
  const event = after.ib_project_events[1]
  assert.equal(pair.seq, event.seq)
  assert.equal(pair.rev, 2)
  assert.equal(pair.k, after.ib_heads[0].k)
  assert.equal(after.ib_heads[0].rev, 2)
  assert.equal(event.body, after.ib_heads[0].body)
  const { criterion, proof } = JSON.parse(pair.payload)
  assert.deepEqual([criterion.id, criterion.projectId, criterion.revision, criterion.method,
    criterion.unit, criterion.comparator, criterion.limit], ['CR-002', pins.projectId, 2, method, 'mm', '<=', 0.05])
  assert.equal(proof.contractId, criterion.id)
  assert.equal(proof.status, oracle.status)
  assert.deepEqual(proof.interval, oracle.interval)
  assert.deepEqual(proof.observation, oracle.observation)
  assert.deepEqual(call({ action: 'open', name: request.name }).result.details, { ...pins, revision: 2 })
})

for (const kind of ['stale', 'wrong project']) {
  test('#1082 ' + kind + ' refusal leaves all rows and file bytes unchanged', t => {
    const { call, save, state, files } = bench(t)
    const ids = kind === 'stale' ? [pins.projectId] : ['synthetic-foreign']
    if (kind === 'stale') assert.equal(call({ ...save, revision: 1 }).result.details.manifest.revision, 2)
    const opened = call({ action: 'open', name: request.name }, ids)
    if (kind === 'stale') assert.equal(opened.result.details.revision, 2)
    else assert.match(opened.error, /No match/)
    const before = state()
    const bytes = files()
    const response = call(request, ids)
    assert.deepEqual(Object.keys(response), ['error'])
    assert.match(response.error, kind === 'stale' ? /out of date/ : /No match/)
    assert.doesNotMatch(response.error, /synthetic-demo-a|synthetic-trial|synthetic-obs-1|10\.04|inconclusive/i)
    assert.deepEqual(state(), before)
    assert.deepEqual(files(), bytes)
    t.diagnostic(response.error)
  })
}

test('#1082 missing config, incompatible binding and caller overrides do not write', t => {
  const { call, state, files, save } = bench(t)
  const before = state()
  const bytes = files()
  for (const [input, trusted, reason] of [
    [request, {}, /configure a trusted inspection binding/],
    [request, { inspectionBinding: { ...binding, editToken: save.editToken, snapshotId: 'another' } }, /No trusted inspection binding/],
    [request, { inspectionBinding: { ...binding, editToken: save.editToken,
      criterion: { ...binding.criterion, limit: 0.1 } } }, /Cannot bind/],
    [{ ...request, verdict: 'accepted' }, undefined, /request fields/],
    [{ ...request, database: '/unused.sqlite' }, undefined, /request fields/],
    [{ ...request, observation: { ...observation, verdict: 'accepted' } }, undefined, /request fields/]
  ]) {
    const refusal = call(input, undefined, trusted)
    assert.deepEqual(Object.keys(refusal), ['error'])
    assert.match(refusal.error, reason)
    assert.deepEqual(state(), before)
    assert.deepEqual(files(), bytes)
  }
})


test('#1082 legacy schema excludes all inspection-only fields and plain save still works', t => {
  const { call, save, state, files } = bench(t)
  const schema = call({}, undefined, undefined, 'schema')
  const legacy = schema.anyOf.filter(branch => branch.properties?.action?.const !== 'recordInspection')
  assert.ok(legacy.length > 0)
  for (const branch of legacy) {
    for (const field of ['criterionId', 'expectedRevision', 'observation']) {
      assert.ok(branch.not.anyOf.some(rule => JSON.stringify(rule) === JSON.stringify({ required: [field] })),
        'legacy branch must reject ' + field)
    }
  }

  const update = { ...save, revision: 1 }
  const before = state()
  const bytes = files()
  const refusal = call({ ...update, criterionId: 'CR-002' })
  assert.deepEqual(Object.keys(refusal), ['error'])
  assert.deepEqual(state(), before)
  assert.deepEqual(files(), bytes)
  assert.equal(call(update).result.details.manifest.revision, 2)
  assert.deepEqual(Object.values(state()).map(rows => rows.length), [1, 2, 0, 0])
})

test('#1082 interruption before commit rolls back the head, event and pair', t => {
  const { call, cut, state, database } = bench(t)
  const before = state()
  const bytes = readFileSync(database)
  cut('before-commit', 81)
  // Give SQLite a writable reopen to recover any hot rollback journal.
  const recovery = new DatabaseSync(database)
  try { recovery.prepare('SELECT rev FROM ib_heads').get() } finally { recovery.close() }
  assert.deepEqual(state(), before)
  assert.deepEqual(readFileSync(database), bytes)
  assert.deepEqual(call({ action: 'open', name: request.name }).result.details, { ...pins, revision: 1 })
})

test('#1082 lost acknowledgement after commit: exact v1 retry leaves one v2 inspection', t => {
  const { call, cut, state, files } = bench(t)
  const before = state()
  cut('after-commit', 82)
  const committed = state()
  const bytes = files()
  assert.deepEqual(Object.values(committed).map(rows => rows.length), [1, 2, 1, 0])
  assert.deepEqual(committed.ib_project_events[0], before.ib_project_events[0])
  assert.equal(committed.ib_heads[0].rev, 2)
  assert.equal(committed.ib_pairs[0].rev, 2)
  assert.equal(committed.ib_pairs[0].seq, committed.ib_project_events[1].seq)
  assert.equal(committed.ib_pairs[0].k, committed.ib_heads[0].k)
  assert.equal(JSON.parse(committed.ib_pairs[0].payload).proof.observation.id, observation.id)
  assert.deepEqual(call({ action: 'open', name: request.name }).result.details, { ...pins, revision: 2 })
  const refusal = call(request)
  assert.deepEqual(Object.keys(refusal), ['error'])
  assert.match(refusal.error, /out of date/)
  assert.deepEqual(state(), committed)
  assert.deepEqual(files(), bytes)
})
