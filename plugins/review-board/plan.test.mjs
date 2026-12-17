import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'

test('standalone Review Board discovers one planner and enforces the host snapshot', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'iron-plan-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const root = join(dir, 'artifact')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), root])
  function digest() {
    const hash = createHash('sha256')
    for (const file of readdirSync(root, { recursive: true }).sort()) {
      if (file !== 'checkride') hash.update(file).update(readFileSync(join(root, file)))
    }
    return hash.digest('hex')
  }
  const before = digest()
  t.diagnostic('artifact SHA256 (sorted paths + contents): ' + before)
  const read = file => JSON.parse(readFileSync(join(root, file), 'utf8'))
  const pkg = read('package.json')
  const manifest = read('openclaw.plugin.json')
  assert.equal(manifest.id, 'iron-bird-review-board')
  assert.equal(pkg.name, manifest.id)
  assert.deepEqual(pkg.openclaw.extensions, ['./index.mjs'])
  assert.equal(manifest.configSchema.additionalProperties, false)
  assert.deepEqual(manifest.contracts.tools, ['iron_bird_review_plan'])

  const sdk = join(dir, 'node_modules/openclaw')
  mkdirSync(join(dir, 'node_modules'))
  if (process.env.IRON_BIRD_SDK) {
    symlinkSync(process.env.IRON_BIRD_SDK, sdk, 'dir')
    assert.equal(JSON.parse(readFileSync(join(sdk, 'package.json'))).version, '2026.12.10')
    t.diagnostic('SDK 2026.12.10; simulated host')
  } else {
    mkdirSync(sdk)
    writeFileSync(join(sdk, 'package.json'), JSON.stringify({ exports: { './plugin-sdk/plugin-entry': './entry.mjs' } }))
    writeFileSync(join(sdk, 'entry.mjs'), 'export const definePluginEntry = entry => entry')
    t.diagnostic('fixture SDK; simulated host')
  }
  const { default: entry } = await import(pathToFileURL(join(root, pkg.openclaw.extensions[0])))
  assert.equal(entry.id, manifest.id)
  const tools = []
  const snapshot = { projectId: 'flight', revision: 1, scope: 'overnight', pin: 'a'.repeat(64) }
  const policy = { ...snapshot, allowPlanning: true, minimum: 2, required: ['time', 'dates'] }
  const api = { pluginConfig: policy, registerTool: tool => tools.push(tool) }
  entry.register(api)
  assert.deepEqual(tools.map(tool => tool.name), manifest.contracts.tools)
  const roster = (...ids) => ids.map(id => ({ id, kind: 'agent' }))
  const base = { ...snapshot, schemaVersion: 1, id: 'review' }
  const request = { ...base, reviewers: roster('time', 'dates', 'units') }
  const invoke = patch => tools[0].execute('fixture', { ...request, ...patch })
  const result = await invoke()
  assert.match(result.content[0].text, /not archived/)
  assert.deepEqual(result.details, { ...base, status: 'planned', isolationEvidence: 'unattested',
    archived: false, assignments: [{ reviewerId: 'time' }, { reviewerId: 'dates' }, { reviewerId: 'units' }] })
  for (const patch of [{ schemaVersion: 2 }, { revision: '1' }, { pin: 'b'.repeat(64) },
    { scope: 'other' }, { projectId: 'other' }, { required: [] }, { id: '' },
    { reviewers: roster('dates', 'units') }, { reviewers: roster('time', 'dates', 'time') },
    { reviewers: [...request.reviewers, { id: 'observer', kind: 'human' }] }]) {
    await assert.rejects(invoke(patch))
  }
  for (const unavailable of [undefined, {}, { ...policy, allowPlanning: false },
    { ...policy, minimum: 4 }, { ...policy, minimum: undefined }, { ...policy, extra: true }]) {
    api.pluginConfig = unavailable
    await assert.rejects(invoke())
  }
  api.pluginConfig = policy
  assert.deepEqual(await invoke(), result)
  assert.equal(digest(), before)
})
