import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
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
    plugin.register({pluginConfig: {database: process.argv[1]}, registerTool: x => tool = x})
    console.log(JSON.stringify(await tool.execute('test', JSON.parse(process.argv[2]))))
  `
  const run = (input, file = join(root, 'demo.sqlite')) => JSON.parse(execFileSync(process.execPath,
    ['--input-type=module', '-e', script, file, JSON.stringify(input)], {cwd: dir, stdio: 'pipe'}))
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
})
