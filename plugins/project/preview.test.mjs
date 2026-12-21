import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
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
    let tool
    plugin.register({pluginConfig: {database: process.argv[1], ...JSON.parse(process.argv[3])}, registerTool: x => tool = x})
    console.log(JSON.stringify(await tool.execute('test', JSON.parse(process.argv[2]))))
  `
  const run = (input, file = join(root, 'demo.sqlite'), config = {}) => JSON.parse(execFileSync(process.execPath,
    ['--input-type=module', '-e', script, file, JSON.stringify(input), JSON.stringify(config)], {cwd: dir, stdio: 'pipe'}))
  const pins = {projectId: 'A', snapshotId: 'S'}
  const create = {...pins, action: 'save', revision: 0, name: 'Demo A'}
  const open = {...pins, action: 'open', revision: 1}
  assert.throws(() => run(create, ''), /private project database/)
  assert.equal(run(create).details.manifest.revision, 1)
  const {schemaVersion, projectId, id, revision, name} = run(open).details.manifest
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
  const change = {...create, revision: 1, name: 'Demo A revised'}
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
