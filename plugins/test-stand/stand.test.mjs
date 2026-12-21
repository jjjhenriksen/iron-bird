import { discoverPlugins } from '../registry.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

test('standalone synthetic Test Stand', async t => {
  const root = mkdtempSync(join(tmpdir(), 'stand-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, "test-stand")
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
  writeFileSync(join(root, 'registry.json'), '["test-stand"]')
  const registry = discoverPlugins(root)
  assert.deepEqual([...registry.keys()], [plugin.id])
  assert.equal(registry.get(plugin.id).manifest.version, json('package.json').version)
  assert.equal(manifest.version, '0.1.0')
  const scope = { projectId: 'bridge', planId: 'load', revision: 1, kind: 'supervised-test',
    specimen: 'A', conditions: 'dry', runId: 'trial-1' }
  const plan = { ...scope, hold: 'cleared' }
  const observation = { ...scope, author: 'fixture', source: 'synthetic log',
    recordedAt: '2026-12-18T10:00Z', reading: 'support lost at 45 s' }
  const run = input => tools[0].execute('fixture', input)
  await t.test('panel reopens only consistent synthetic tool details', async () => {
    const panel = await import(pathToFileURL(join(dir, manifest.controlUi.entry)))
    assert.equal(panel.default.id, manifest.id)
    assert.match(readFileSync(join(dir, manifest.controlUi.styles[0]), 'utf8'), /IBStandConcrete/)
    const open = value => panel.inspect(JSON.stringify(value))
    for (const input of [{ plan }, { plan: { ...plan, hold: 'held' }, observation }, { plan, observation }]) {
      const { details } = await run(input)
      assert.deepEqual(open(details), details)
    }
    const { details } = await run({ plan, observation })
    for (const patch of [{ planId: 'other' }, { revision: '1' }, { runId: 'other' },
      { recordedAt: 'bad' }, { source: '' }, { conditions: 'wet' }])
      assert.throws(() => open({ ...details, observation: { ...observation, ...patch } }))
    for (const patch of [{ synthetic: false }, { status: 'not-run' }, { observation: null },
      { plan: { ...plan, hold: 'held' } }, { reason: 'Passed' }])
      assert.throws(() => open({ ...details, ...patch }))
  })
  await t.test('a hold overrides even a matching record; a cleared plan alone is not a run', async () => {
    const held = await run({ plan: { ...plan, hold: 'held' }, observation })
    assert.equal(held.details.status, 'not-run')
    assert.equal(held.details.observation, undefined)
    assert.doesNotMatch(held.content[0].text, /support lost/)
    assert.equal((await run({ plan })).details.status, 'not-run')
  })
  await t.test('matching records preserve provenance and adverse readings without a verdict', async () => {
    for (const kind of ['experiment', 'simulation', 'supervised-test']) {
      const input = { plan: { ...plan, kind }, observation: { ...observation, kind } }
      const before = structuredClone(input)
      const { details, content } = await run(input)
      assert.deepEqual(input, before)
      assert.equal(details.status, 'recorded')
      assert.deepEqual(details.observation, before.observation)
      assert.match(content[0].text, /Synthetic: recorded/)
      assert.match(content[0].text, /support lost/)
      assert.match(content[0].text, /synthetic log/)
    }
  })
  await t.test('reject scope drift and missing or invalid provenance', async () => {
    for (const key of Object.keys(scope)) {
      await assert.rejects(run({ plan, observation: { ...observation,
        [key]: key === 'kind' ? 'experiment' : 'other' } }), /scope/)
    }
    for (const bad of [{ author: ' ' }, { source: '' }, { recordedAt: '2026-02-30T10:00Z' },
      { recordedAt: '2026-12-18T10:00' }, { reading: '' }])
      await assert.rejects(run({ plan, observation: { ...observation, ...bad } }), TypeError)
  })
})
