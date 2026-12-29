import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { copyFileSync, readdirSync, mkdtempSync, mkdirSync, renameSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

test('standalone project preview preserves pins without writes', async t => {
  const root = mkdtempSync(join(tmpdir(), 'project-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'project')
  execFileSync(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url)), dir])
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./stub.mjs"}}')
  writeFileSync(join(sdk, 'stub.mjs'), 'export const definePluginEntry = entry => entry')
  const json = file => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  const manifest = json('openclaw.plugin.json')
  const entry = json('package.json').openclaw.extensions[0]
  const plugin = (await import(pathToFileURL(join(dir, entry)))).default
  assert.equal(plugin.id, manifest.id)
  const tools = []
  plugin.register({ registerTool: tool => tools.push(tool) })
  assert.deepEqual(tools.map(tool => tool.name), manifest.contracts.tools)
  assert.equal(tools.length, 1)
  assert.equal(manifest.version, json('package.json').version)
  await t.test('a locked save requires reopening and comparing, not retrying', async () => {
    const database = join(root, 'busy.db')
    let writer
    plugin.register({ pluginConfig: { database }, registerTool: tool => { writer = tool } })
    const run = input => writer.execute('busy', { projectId: 'P', snapshotId: 'S', ...input })
    const save = (revision, name, editToken) => run({ action: 'save', revision, name,
      ...(editToken && { editToken }) })
    const original = await save(0, 'Original')
    const before = readFileSync(database)
    const lock = new DatabaseSync(database)
    try {
      lock.exec('BEGIN IMMEDIATE')
      await assert.rejects(save(1, 'Blocked', original.details.editToken), /busy.*reopen.*Compare/)
    } finally {
      lock.close()
    }
    assert.deepEqual(readFileSync(database), before)
    const latest = await run({ action: 'open', revision: 0 })
    assert.deepEqual(latest.details.manifest, original.details.manifest)
    await assert.rejects(save(1, 'Unbound'), /new edit decision/)
    assert.deepEqual(readFileSync(database), before)
    assert.equal((await save(1, 'Explicit', latest.details.editToken)).details.manifest.revision, 2)
    await assert.rejects(save(1, 'Stale', original.details.editToken), /out of date/)
  })
  const pins = { projectId: 'P', snapshotId: 'S', revision: 2, preset: 'civil' }
  const fields = { schemaVersion: 1, projectId: 'P', id: 'S', revision: 2, name: 'Span: "A"' }
  const original = JSON.stringify(fields)
  const path = join(root, 'project.json')
  writeFileSync(path, original)
  const fileJson = readFileSync(path, 'utf8')
  const run = input => tools[0].execute('fixture', { ...pins, ...input })
  const conversation = { fields, confirmed: true }
  const first = { assemblyId: 'deck', owner: 'Team A' }
  const second = { assemblyId: 'pier', owner: 'Team B' }
  const responsibility = {
    projectId: 'P', snapshotId: 'S', revision: 2, scope: 'Span fit', assemblies: [first, second]
  }
  for (const source of [{ fileJson }, conversation]) {
    const checked = await run({ ...source, responsibility })
    assert.deepEqual(checked.details.responsibility, responsibility)
    assert.ok(checked.content[0].text.includes(JSON.stringify(responsibility)))
    assert.ok(!Object.hasOwn(checked.details.snapshot, 'responsibility'))
    checked.details.responsibility.assemblies[0].owner = 'changed'
    assert.equal(first.owner, 'Team A')
    for (const bad of [
      { projectId: 'Q' }, { snapshotId: 'other' }, { revision: 1 }, { revision: '2' },
      { scope: ' ' }, { assemblies: [] }, { assemblies: [first, { ...second, assemblyId: 'deck' }] },
      { assemblies: [{ assemblyId: 'pier' }] }, { assemblies: [{ ...first, owner: ' ' }] },
      { assemblies: [{ ...first, approved: true }] }, { approved: true }
    ]) await assert.rejects(run({ ...source, responsibility: { ...responsibility, ...bad } }),
      /responsibility|scope|assembly/i)
  }
  const result = await run({ fileJson })
  assert.ok(!Object.hasOwn(result.details, 'responsibility'))
  assert.deepEqual(result, await run(conversation))
  assert.deepEqual(result.details.snapshot.claims, [])
  assert.equal(result.details.snapshot.revision, 2)
  assert.ok(Object.keys(result.details.defaults.milestones).length)
  for (const source of [{ fileJson }, conversation]) {
    for (const mismatch of [{ projectId: 'other' }, { snapshotId: 'T' }, { revision: 3 },
      { revision: '2' }, { projectId: 'other', snapshotId: 'T', revision: 3 }]) {
      await assert.rejects(run({ ...source, ...mismatch }), {
        name: 'TypeError',
        message: 'Project pin mismatch: check ' + Object.keys(mismatch).join(', ') + ' against the source.'
      })
    }
  }
  await assert.rejects(run({ fileJson: '{"revision":3,' + original.slice(1) }), /Duplicate/)
  await assert.rejects(run({ fileJson, ...conversation }), /one source/)
  await assert.rejects(run({ fields }), /Confirm/)
  await assert.rejects(run({ ...conversation, fields: { ...fields, claims: [null] } }))
  await assert.rejects(run({ fileJson, preset: '__proto__' }), /Unknown preset/)
  assert.equal(JSON.stringify(fields), original)
  assert.equal(readFileSync(path, 'utf8'), original)
})

test('packaged panel inspects reopened responsibility pins, not mixed revisions', async t => {
  const { sqliteStore } = await import('../../packages/core/storage.mjs')
  const root = mkdtempSync(join(tmpdir(), 'project-panel-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'pkg')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), dir])
  const { controlUi, id } = JSON.parse(readFileSync(join(dir, 'openclaw.plugin.json')))
  const { default: plugin, inspect, fileStatus } = await import(pathToFileURL(join(dir, controlUi.entry)))
  assert.equal(plugin.id, id)
  assert.match(readFileSync(join(dir, controlUi.styles[0]), 'utf8'), /data:image\/webp/)
  const file = join(root, 'test.db')
  const manifest = { schemaVersion: 1, projectId: 'P', id: 'S', revision: 1, name: 'Bench',
    configurations: [], claims: [], dependencies: [], evidence: [] }
  const row = { assemblyId: 'Wing', owner: 'Structures' }
  const plan = { projectId: 'P', snapshotId: 'S', revision: 1, scope: 'Load test', assemblies: [row] }
  const db = sqliteStore(file)
  try { db.write(manifest, 0, plan) } finally { db.close() }
  const reopened = sqliteStore(file)
  let record
  try { record = reopened.readProject('P', 'S') } finally { reopened.close() }
  assert.deepEqual(inspect(JSON.stringify(record)), { name: 'Bench', ...plan })
  const token = 'ab09'.repeat(16)
  const guarded = { ...record, editToken: token }
  const projection = inspect(JSON.stringify(guarded))
  assert.deepEqual(projection, { name: 'Bench', ...plan })
  assert.ok(!fileStatus(projection).includes(token))
  for (const editToken of [null, 7, [token], {}, '', token.slice(1), token + '0',
    token.toUpperCase(), 'g'.repeat(64), token + '\n'])
    assert.throws(() => inspect(JSON.stringify({ ...record, editToken })))
  assert.throws(() => inspect(JSON.stringify({ ...guarded, extra: true })))
  assert.throws(() => inspect(JSON.stringify({ ...guarded, responsibility: { ...plan, revision: 2 } })))
  const stripped = { ...record }
  delete stripped.responsibility
  assert.equal(fileStatus(inspect(JSON.stringify(stripped))),
    'File revision 1 · No responsibility plan in this file')
  for (const change of [{ projectId: 'Q' }, { snapshotId: 'T' }, { revision: 2 },
    { scope: '' }, { assemblies: [row, row] }, { assemblies: [{ ...row, owner: ' ' }] }])
    assert.throws(() => inspect(JSON.stringify({ manifest, responsibility: { ...plan, ...change } })))
  for (const text of ['{', 'null', JSON.stringify({ manifest, responsibility: null }),
    JSON.stringify(record).replace('"revision":1', '"revision":1.00000000000000001')])
    assert.throws(() => inspect(text))
})

test('save without a plan, exit, and inspect the same reopened revision in the packaged panel', async t => {
  const root = mkdtempSync(join(tmpdir(), 'saved-project-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'project')
  execFileSync(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url)), dir])
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./stub.mjs"}}')
  writeFileSync(join(sdk, 'stub.mjs'), 'export const definePluginEntry = entry => entry')
  const script = `
    import plugin from './dist/index.mjs'
    import { DatabaseSync } from 'node:sqlite'
    if (process.argv[4] === 'after-begin') {
      const exec = DatabaseSync.prototype.exec
      DatabaseSync.prototype.exec = function (sql) {
        const result = exec.call(this, sql)
        if (sql === 'BEGIN IMMEDIATE') {
          // Same file, pins and visible head, but a different valid earlier event.
          const changed = this.prepare("UPDATE ib_project_events SET body=json_set(body,'$.name','Changed') WHERE seq=1").run()
          if (!this.isTransaction || changed.changes !== 1) throw Error('Injection failed')
        }
        return result
      }
    }
    let tool
    plugin.register({pluginConfig: {database: process.argv[1], ...JSON.parse(process.argv[3])}, registerTool: x => tool = x})
    console.log(JSON.stringify(await tool.execute('test', JSON.parse(process.argv[2]))))
  `
  const run = (input, file = join(root, 'demo.sqlite'), config = {}, mode = '') => JSON.parse(execFileSync(process.execPath,
    ['--input-type=module', '-e', script, file, JSON.stringify(input), JSON.stringify(config), mode], {cwd: dir, stdio: 'pipe'}))
  const pins = {projectId: 'A', snapshotId: 'S'}
  const create = {...pins, action: 'save', revision: 0, name: 'Demo A'}
  const open = {...pins, action: 'open', revision: 1}
  await t.test('#1099 a pending rename stays on its original store and history across restarts', () => {
    const active = join(root, 'active.sqlite')
    const other = join(root, 'other.sqlite')
    const parked = join(root, 'parked.sqlite')
    const load = (file, name) => {
      const first = run({ ...create, name }, file).details
      const saved = run({ ...create, revision: 1, editToken: first.editToken }, file).details
      const reopened = run({ ...open, revision: 2 }, file)
      assert.deepEqual(reopened.details, saved)
      assert.ok(!JSON.stringify(reopened).includes(name))
      assert.ok(!JSON.stringify(reopened).includes(file))
      return saved
    }
    const a = load(active, 'First A')
    const b = load(other, 'First B')
    assert.deepEqual(a.manifest, b.manifest)
    assert.match(a.editToken, /^[0-9a-f]{64}$/)
    assert.notEqual(a.editToken, b.editToken)
    const edit = { ...create, name: 'A only', revision: 2, editToken: a.editToken }
    const refuse = (input, mode) => {
      const before = readFileSync(active)
      assert.throws(() => run(input, active, {}, mode), /new edit decision/)
      assert.deepEqual(readFileSync(active), before)
    }
    const original = readFileSync(active)
    renameSync(active, parked)
    renameSync(other, active)
    const replacement = readFileSync(active)
    assert.throws(() => run({ ...edit, revision: 1 }, active), /out of date/)
    assert.deepEqual(readFileSync(active), replacement)
    refuse(edit)
    assert.deepEqual(readFileSync(parked), original)
    renameSync(active, other)
    assert.throws(() => run(edit, active), /check|decision/i)
    assert.throws(() => readFileSync(active), { code: 'ENOENT' })
    copyFileSync(parked, active)
    refuse(edit) // Even byte-identical copies are not the original file.
    renameSync(parked, active)
    refuse({ ...create, revision: 2 })
    refuse({ ...edit, editToken: b.editToken })
    refuse(edit, 'after-begin')
    assert.deepEqual(readFileSync(active), original)
    // Interleaved snapshot writes neither inherit nor invalidate A's decision.
    const sibling = { ...create, snapshotId: 'sibling' }
    const first = run(sibling, active).details
    run({ ...sibling, revision: 1, editToken: first.editToken }, active)
    refuse({ ...edit, snapshotId: sibling.snapshotId })
    const result = run(edit, active).details
    assert.equal(result.manifest.revision, 3)
    assert.equal(result.manifest.name, edit.name)
    assert.notEqual(result.editToken, edit.editToken)
    assert.deepEqual(readFileSync(other), replacement)
  })
  const missing = join(root, 'missing.sqlite')
  assert.throws(() => run(open, missing), /Ask the host to check/)
  assert.throws(() => readFileSync(missing), {code: 'ENOENT'})
  const unrelated = join(root, 'unrelated.sqlite')
  const unrelatedDb = new DatabaseSync(unrelated)
  unrelatedDb.exec('CREATE TABLE other (id INTEGER)')
  unrelatedDb.close()
  const unrelatedBytes = readFileSync(unrelated)
  assert.throws(() => run(open, unrelated), /Ask the host to check/)
  assert.deepEqual(readFileSync(unrelated), unrelatedBytes)
  assert.throws(() => run(create, ''), /private project database/)
  assert.equal(run(create).details.manifest.revision, 1)
  const {manifest: {schemaVersion, projectId, id, revision, name}, editToken} = run(open).details
  assert.deepEqual({schemaVersion, projectId, id, revision, name}, {schemaVersion: 1, projectId: 'A', id: 'S', revision: 1, name: 'Demo A'})
  const { controlUi } = JSON.parse(readFileSync(join(dir, 'openclaw.plugin.json')))
  const { inspect, fileStatus } = await import(pathToFileURL(join(dir, controlUi.entry)))
  const ordinary = inspect(JSON.stringify(run(open).details))
  assert.equal(fileStatus(ordinary), 'File revision 1 · No responsibility plan in this file')
  assert.deepEqual(ordinary,
    { name, projectId, snapshotId: id, revision })
  assert.throws(() => run({...open, projectId: 'B'}), /No match/)
  assert.throws(() => run({...open, database: 'other'}), /Check the project/)
  assert.throws(() => run({...create, revision: 1, name: ' '}), /Check the project/)
  const change = {...create, revision: 1, name: 'Demo A revised', editToken}
  assert.equal(run(change).details.manifest.revision, 2)
  assert.throws(() => run({...change, name: 'Lost'}), /out of date/)
  assert.throws(() => run(create), /out of date/)
  assert.throws(() => run(open), /out of date/)
  assert.equal(run({...open, revision: 0}).details.manifest.revision, 2)
  assert.equal(run({...open, revision: 2}).details.manifest.name, change.name)

  // Each call registers the packaged tool in a new process.
  const db = join(root, 'demo.sqlite')
  const config = JSON.parse(readFileSync(join(dir, 'openclaw.plugin.json'))).configSchema
  assert.equal(config.additionalProperties, false)
  assert.equal(config.properties.projectIds.minItems, 1)
  const query = {action: 'open', name: change.name}
  const lookup = (projectIds, input = query) => run(input, db, {projectIds})
  const before = readFileSync(db)
  assert.deepEqual(lookup(['A']).details, {...pins, revision: 2})
  for (const ids of [undefined, [], 'A', ['A', ' '], ['A', null], ['A', 'A']])
    assert.throws(() => lookup(ids), /configure the project list/)
  for (const name of [create.name, 'Missing', change.name.toLowerCase()])
    assert.throws(() => lookup(['A'], {...query, name}), /No match/)
  assert.throws(() => lookup(['B']), /No match/)
  for (const extra of [{projectIds: ['A']}, {database: db}, {revision: 0}, pins, {action: 'save'}])
    assert.throws(() => lookup(['A'], {...query, ...extra}), /Use only|Check the project/)
  assert.throws(() => run({...change, name: 'Pending'}), /new edit decision/)
  assert.deepEqual(readFileSync(db), before)
  run({...create, projectId: 'B', name: change.name})
  const duplicate = readFileSync(db)
  assert.throws(() => lookup(['A', 'B']), /Multiple matches/)
  assert.deepEqual(lookup(['A']).details, {...pins, revision: 2})
  assert.deepEqual(readFileSync(db), duplicate)
  const absent = join(root, 'absent.sqlite')
  assert.throws(() => run(query, absent, {projectIds: ['A']}), /check storage/)
  assert.throws(() => readFileSync(absent), {code: 'ENOENT'})

  // Hold the transaction in the same process as the packaged tool.
  const entry = (await import(pathToFileURL(join(dir, 'dist/index.mjs')))).default
  let local
  entry.register({ pluginConfig: {database: db, projectIds: ['A']}, registerTool: x => local = x })
  const contender = () => execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { DatabaseSync } from 'node:sqlite'
    const other = new DatabaseSync(process.argv[1])
    try {
      other.exec('BEGIN IMMEDIATE; ROLLBACK')
      process.stdout.write('free')
    } catch (error) {
      if (error.errcode !== 5) throw error
      process.stdout.write('busy')
    } finally { other.close() }
  `, db], {encoding: 'utf8', stdio: 'pipe'})
  const writer = new DatabaseSync(db)
  try {
    writer.exec('BEGIN IMMEDIATE')
    assert.equal(contender(), 'busy')
    assert.deepEqual((await local.execute('test', query)).details, {...pins, revision: 2})
    assert.equal(contender(), 'busy')
    writer.exec('ROLLBACK')
    assert.equal(contender(), 'free')
  } finally { writer.close() }

  const wal = new DatabaseSync(db)
  const files = () => readdirSync(root).sort()
  const snapshot = () => files().filter(f => f.startsWith('demo.sqlite'))
    .map(f => [f, readFileSync(join(root, f))])
  function refuseWal() {
    const names = files()
    const bytes = snapshot()
    for (const ids of [['A'], ['A', 'B']]) {
      assert.throws(() => lookup(ids), /requires a rollback-journal database/)
      assert.deepEqual(files(), names)
      assert.deepEqual(snapshot(), bytes)
    }
  }
  try {
    assert.equal(wal.prepare('PRAGMA journal_mode=WAL').get().journal_mode, 'wal')
    wal.exec('CREATE TABLE wal_control (id INTEGER)')
    refuseWal()
  } finally { wal.close() }
  assert.deepEqual(snapshot().map(([name]) => name), ['demo.sqlite'])
  refuseWal()
})

test('packaged Project recalls only the current named inspection after restart', async t => {
  const { sqliteStore } = await import('../../packages/core/storage.mjs')
  // Proof produces the fixture only. The fresh reader has only Project and the SDK stub.
  const { inspectionContract, inspect } = await import('../../packages/proof/index.mjs')
  const root = mkdtempSync(join(tmpdir(), 'inspection-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'project')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), dir])
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, {recursive: true})
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./stub.mjs"}}')
  writeFileSync(join(sdk, 'stub.mjs'), 'export const definePluginEntry = entry => entry')
  const db = join(root, 'private.sqlite')
  const { normalizeConfiguration } = await import('../../packages/core/index.mjs')
  const first = normalizeConfiguration('conversation', {
    schemaVersion: 1, projectId: 'lab', id: 'trial', revision: 1, name: 'Demo A'
  })
  const scope = {specimenId: 'S1', designRevision: 'B', asBuilt: 'B', conditions: '20 C', dimension: 'width'}
  const contract = inspectionContract('lab', 2, {...scope, nominal: 10, tolerance: 0.05})
  const proof = inspect(contract, {...scope, schemaVersion: 1, id: 'reading', projectId: 'lab',
    revision: 2, source: 'bench', author: 'fixture', recordedAt: '2026-12-01T12:00Z',
    unit: 'mm', value: 10.05, expandedUncertainty: 0.01})
  const criterion = {schemaVersion: 1, projectId: 'lab', id: contract.id, revision: 2,
    quantity: 'absolute width deviation from 10 mm', condition: '20 C', unit: 'mm',
    method: 'inspection', comparator: '<=', limit: 0.05}
  function save(row, pair) {
    const store = sqliteStore(db)
    try { store.write(row, row.revision - 1, undefined, pair) } finally { store.close() }
  }
  const script = `
    import { readFileSync } from 'node:fs'
    const { openclaw } = JSON.parse(readFileSync('./package.json', 'utf8'))
    const { default: plugin } = await import(openclaw.extensions[0])
    let tool
    plugin.register({pluginConfig: JSON.parse(process.argv[1]), registerTool: x => tool = x})
    try { console.log(JSON.stringify(await tool.execute('read', JSON.parse(process.argv[2])))) }
    catch (error) { console.log(JSON.stringify({error: error.message})) }
  `
  const snapshot = () => readdirSync(root).sort().map(name => [name,
    ['project', 'node_modules'].includes(name) ? null : readFileSync(join(root, name))])
  function run(projectIds = ['lab'], extra = {}) {
    const before = snapshot()
    const result = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script,
      JSON.stringify({database: db, projectIds}),
      JSON.stringify({action: 'inspection', name: 'Demo A', ...extra})], {cwd: dir, stdio: 'pipe'}))
    assert.deepEqual(snapshot(), before)
    return result
  }
  assert.match(run().error, /check storage/)
  save(first)
  assert.equal(run().details.inspection, null)
  save({...first, revision: 2}, {criterion, proof})
  const result = run()
  assert.equal(result.details.revision, 2)
  assert.equal(result.details.inspection.proofId, proof.id)
  assert.equal(result.details.inspection.status, 'inconclusive')
  for (const fragment of ['version 2', 'inconclusive', '10.05 ± 0.01 mm', 'CR-002',
      'absolute width deviation from 10 mm', '<= 0.05 mm', 'inspection', 'does not verify'])
    assert.ok(result.content[0].text.includes(fragment), fragment)
  assert.match(run([]).error, /configure/)
  assert.match(run(['other']).error, /No match/)
  for (const extra of [{revision: 2}, {projectId: 'lab'}, {database: db}, {projectIds: ['lab']}])
    assert.match(run(['lab'], extra).error, /Use only/)
  save({...first, projectId: 'other'})
  assert.match(run(['other', 'lab']).error, /Multiple matches/)
  assert.equal(run(['other']).details.inspection, null)
  save({...first, revision: 3})
  const latest = run()
  assert.equal(latest.details.inspection, null)
  assert.match(latest.content[0].text, /version 3: No inspection saved/)
  assert.doesNotMatch(JSON.stringify(latest), /inconclusive|CR-002|10\.05/)
})
