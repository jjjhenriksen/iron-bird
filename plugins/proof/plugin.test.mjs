import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const json = path => JSON.parse(readFileSync(path, 'utf8'))

function artifact(t) {
  const root = mkdtempSync(join(tmpdir(), 'proof-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'iron-bird-proof')
  execFileSync(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url)), dir])
  const pkg = json(join(dir, 'package.json'))
  const manifest = json(join(dir, 'openclaw.plugin.json'))
  assert.equal(pkg.name, 'iron-bird-proof')
  assert.equal(manifest.id, pkg.name)
  assert.equal(manifest.configSchema.additionalProperties, false)
  assert.deepEqual(pkg.openclaw.extensions, ['./dist/index.mjs'])
  const entry = pathToFileURL(join(dir, pkg.openclaw.extensions[0]))
  const digest = () => {
    const hash = createHash('sha256')
    for (const file of readdirSync(dir, { recursive: true }).sort()) {
      if (statSync(join(dir, file)).isFile()) hash.update(file).update('\0').update(readFileSync(join(dir, file)))
    }
    return hash.digest('hex')
  }
  mkdirSync(join(root, 'node_modules'))
  return { entry, manifest, digest, sdk: join(root, 'node_modules/openclaw') }
}

test('unavailable SDK cannot register a fallback', async t => {
  const { entry, sdk } = artifact(t)
  // Shadow any ambient SDK with one lacking the required public entry.
  mkdirSync(sdk)
  writeFileSync(join(sdk, 'package.json'), '{"exports":{}}')
  await assert.rejects(import(entry), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' })
})

test('discover and invoke standalone Proof without sibling plugins', async t => {
  const { entry, manifest, digest, sdk } = artifact(t)
  const initial = digest()
  if (process.env.PROOF_SDK) {
    const root = process.env.PROOF_SDK
    assert.equal(json(join(root, 'package.json')).version, '2026.12.10')
    symlinkSync(root, sdk, 'dir')
  } else {
    mkdirSync(sdk)
    writeFileSync(join(sdk, 'package.json'), JSON.stringify({
      exports: { './plugin-sdk/plugin-entry': './entry.mjs' }
    }))
    writeFileSync(join(sdk, 'entry.mjs'), 'export const definePluginEntry = entry => entry')
  }
  t.diagnostic((process.env.PROOF_SDK ? 'SDK 2026.12.10' : 'stub') + ' SHA256 ' + initial)
  const plugin = (await import(entry)).default
  assert.equal(plugin.id, manifest.id)
  assert.throws(() => plugin.register({}), /unavailable/)
  assert.throws(() => plugin.register({ registerTool() { throw new Error('denied') } }), /denied/)
  const tools = []
  plugin.register({ registerTool: tool => tools.push(tool) })
  assert.deepEqual(tools.map(tool => tool.name), manifest.contracts.tools)
  assert.deepEqual(manifest.contracts.tools, ['iron_bird_verify_contract'])
  const run = args => tools[0].execute('synthetic', args)
  // Construct caller data with only the shipped library.
  const { inspectionContract } = await import(new URL('./inspection.mjs', entry))
  const scope = { specimenId: 'S1', designRevision: 'B', asBuilt: 'B',
    conditions: '21 C', dimension: 'width' }
  const contract = inspectionContract('bench', 1, { ...scope, nominal: 10, tolerance: 0.05 })
  const observation = { ...scope, schemaVersion: 1, id: 'm1', projectId: 'bench', revision: 1,
    source: 'bench', author: 'fixture', recordedAt: '2026-12-01T12:00Z', unit: 'mm',
    value: 10.04, expandedUncertainty: 0.03 }
  const { details: first, content } = await run({ contract, observation })
  assert.match(content[0].text, /inconclusive.*10.01.*10.07/)
  assert.doesNotMatch(content[0].text, /reliance blocked/i)
  const mismatch = await run({ contract, observation: { ...observation, specimenId: 'S2' } })
  assert.equal(mismatch.details.status, 'blocked')
  assert.equal(mismatch.details.interval, undefined)
  assert.equal(mismatch.details.reason,
    'Observation scope mismatch: specimenId. Supply a fresh inspection for S1 under drawing B.')
  const combined = await run({ contract, observation: {
    ...observation, specimenId: 'S2', revision: '1', designRevision: 'C', conditions: '22 C'
  } })
  assert.equal(combined.details.status, 'blocked')
  assert.equal(combined.details.reason,
    'Observation scope mismatch: revision, specimenId, designRevision, conditions. Supply a fresh inspection for S1 under drawing B.')
  assert.doesNotMatch(content[0].text, /scope mismatch/i)
  assert.equal(mismatch.content[0].text,
    'Proof check ran. Reliance blocked: ' + mismatch.details.reason + ' No physical measurement was made.')
  assert.deepEqual(first.interval, [10.01, 10.07])
  assert.deepEqual(first.observation, observation)
  const next = { ...observation, id: 'm2', recordedAt: '2026-12-01T13:00Z',
    value: 10.03, expandedUncertainty: 0.01 }
  // Closing nested objects must not erase any of the shipped v1 fields.
  function checkFields(schema, value) {
    if (Array.isArray(value)) {
      for (const item of value) checkFields(schema.items, item)
    } else if (value && typeof value === 'object') {
      assert.deepEqual(Object.keys(schema.properties).sort(), Object.keys(value).sort())
      assert.deepEqual([...schema.required].sort(), Object.keys(value).sort())
      for (const [key, item] of Object.entries(value)) checkFields(schema.properties[key], item)
    } else {
      assert.ok((schema.anyOf ?? [schema]).some(s => s.type === typeof value ||
        (s.type === 'integer' && Number.isInteger(value))))
    }
  }
  const { properties, required } = tools[0].parameters
  assert.deepEqual(required, ['contract'])
  checkFields(properties.contract, contract)
  checkFields(properties.observation, next)
  checkFields(properties.previousResult, first)
  const repeat = observation => run({ contract, observation, previousResult: first })
  assert.equal((await repeat(next)).details.status, 'accepted')
  for (const patch of [{ id: 'm1' }, { recordedAt: '2026-02-30T12:00Z' },
    { specimenId: 'S2' }, { revision: '1' }, { unit: 'cm' }]) {
    assert.equal((await repeat({ ...next, ...patch })).details.status, 'blocked')
  }
  assert.equal((await run({ contract })).details.status, 'blocked')
  await assert.rejects(run({ contract, authorized: true }), TypeError)
  await assert.rejects(run({ contract: { ...contract, schemaVersion: 2 }, observation }), TypeError)
  await assert.rejects(repeat({ ...next, expandedUncertainty: -1 }), TypeError)
  assert.equal(digest(), initial)
})

test('packaged session panel keeps synthetic scope and uncertainty beside chat', async t => {
  const { entry, manifest } = artifact(t)
  const asset = file => new URL('../' + file, entry)
  const panel = (await import(asset(manifest.controlUi.entry))).default
  assert.equal(panel.id, manifest.id)
  assert.match(readFileSync(asset(manifest.controlUi.styles[0]), 'utf8'), /summary:focus-visible/)
  const panels = new Set()
  const deactivate = panel.activate({ ui: { registerPanel(value) {
    panels.add(value)
    return () => panels.delete(value)
  } } })
  assert.equal(panels.size, 1)
  const [spec] = panels
  const doc = { createElement: tag => ({
    tag, children: [], ownerDocument: doc,
    setAttribute() {},
    append(child) {
      this.children.push(child)
      child.remove = () => { this.children = this.children.filter(item => item !== child) }
    }
  }) }
  const text = node => [node.textContent, ...node.children.map(text)].join(' ')
  const container = doc.createElement('div')
  const chat = doc.createElement('textarea')
  container.append(chat)
  const context = sessionKey => ({ props: { sessionKey } })
  const view = spec.mount(container, context('private-A'))
  const prior = container.children[1]
  const { before, pending } = (await import('../../packages/proof/inspection.mjs')).inspectionDemo()
  assert.equal(before.status, 'inconclusive')
  assert.equal(pending.status, 'blocked')
  const output = text(prior)
  for (const range of [before.interval, before.allowed]) assert.ok(output.includes(range.join('–')))
  assert.match(output, /Synthetic.*S1.*Inconclusive.*S2.*Not run · Blocked/s)
  assert.doesNotMatch(output, /private-A|accepted|passed/i)
  view.update(context('private-A'))
  assert.equal(container.children[1], prior)
  view.update(context('private-B'))
  assert.notEqual(container.children[1], prior)
  view.update(context(''))
  assert.doesNotMatch(text(container), /CR-002/)
  view.dispose()
  view.update(context('private-A'))
  assert.deepEqual(container.children, [chat])
  deactivate()
  assert.equal(panels.size, 0)
})
