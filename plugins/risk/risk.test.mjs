import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

async function standalone(t) {
  const root = mkdtempSync(join(tmpdir(), 'risk-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'risk')
  execFileSync(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url)), dir])
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./entry.mjs"}}')
  writeFileSync(join(sdk, 'entry.mjs'), 'export const definePluginEntry = entry => entry')
  const json = name => JSON.parse(readFileSync(join(dir, name), 'utf8'))
  const pkg = json('package.json')
  const manifest = json('openclaw.plugin.json')
  assert.equal(manifest.version, pkg.version)
  assert.equal(Object.hasOwn(manifest, 'contractVersions'), false)
  assert.deepEqual(pkg.ironBird.contractVersions, ['1.0.0'])
  const entry = await import(pathToFileURL(join(dir, pkg.openclaw.extensions[0])))
  assert.equal(entry.default.id, manifest.id)
  const tools = []
  entry.default.register({ registerTool: tool => tools.push(tool) })
  assert.deepEqual(tools.map(t => t.name), manifest.contracts.tools)
  return tools[0]
}

const pin = { schemaVersion: 1, projectId: 'bridge', revision: 1 }
const mode = { ...pin, id: 'F1' }
const node = (id, kind, text, ...next) => ({ ...pin, id, kind, text, next, source: 'worksheet-' + id })
const records = [
  node('F1', 'mode', 'joint opens', 'E'),
  node('E', 'effect', 'span collapses', 'H', 'H2'),
  node('H', 'hazard', 'falling load', 'C', 'D'),
  node('H2', 'hazard', 'splinters'),
  node('C', 'mitigation', 'cure hold', 'V'),
  node('D', 'mitigation', 'guard', 'missing'),
  node('V', 'evidence', 'log')
]

test('Risk alone retains linked, unchecked and uncontrolled branches', async t => {
  const tool = await standalone(t)
  const { content, details } = await tool.execute('inspect', { mode, records })
  assert.equal(details.residualRisk, 'unresolved')
  assert.deepEqual(details.paths.map(p => p.status), ['evidence-linked', 'evidence-missing', 'uncontrolled'])
  assert.deepEqual(details.paths[0].chain.map(s => s.id), ['F1', 'E', 'H', 'C', 'V'])
  assert.equal(details.paths[0].chain.at(-1).source, 'worksheet-V')
  assert.equal(details.paths[1].target, 'missing')
  assert.match(content[0].text, /Synthetic bridge revision 1.*unresolved/)
  assert.match(content[0].text, /span collapses.*falling load.*cure hold/)
})

test('reject foreign evidence rather than filtering or inheriting it', async t => {
  const tool = await standalone(t)
  for (const change of [{ revision: 2 }, { revision: '1' }, { projectId: 'other' }]) {
    const mixed = [...records.slice(0, -1), { ...records.at(-1), ...change }]
    await assert.rejects(tool.execute('inspect', { mode, records: mixed }), /Mixed/)
  }
  await assert.rejects(tool.execute('inspect', { mode, records: [...records, records[0]] }), /Invalid/)
})

test('direct Risk calls reject undeclared fields before tracing', async t => {
  const tool = await standalone(t)
  const inspect = input => tool.execute('inspect', input)
  const baseline = await inspect({ mode, records })
  await assert.rejects(inspect({ mode, records, approved: true }), /Remove request\.approved/)
  await assert.rejects(inspect({ mode: { ...mode, approved: false }, records }), /Remove mode\.approved/)
  await assert.rejects(inspect({ mode, records: [{ ...records[0], approved: true }] }),
    /Remove records\[0\]\.approved/)
  const foreign = { ...records[0], id: 'unused', projectId: 'other' }
  await assert.rejects(inspect({ mode, records: [...records, foreign] }), /Mixed project/)
  assert.deepEqual(await inspect({ mode, records }), baseline)
})

test('direct Risk calls identify missing and malformed inputs', async t => {
  const tool = await standalone(t)
  for (const input of [null, undefined, []])
    await assert.rejects(tool.execute('inspect', input), /request.*object/)
  await assert.rejects(tool.execute('inspect', {}), /mode/)
  await assert.rejects(tool.execute('inspect', { mode }), /records/)
  await assert.rejects(tool.execute('inspect', { mode, records: [] }), /records/)
  for (const key of Object.keys(records[0])) {
    const incomplete = { ...records[0] }
    delete incomplete[key]
    await assert.rejects(tool.execute('inspect', { mode, records: [incomplete] }),
      error => error.message.includes('records[0].' + key))
  }
  for (const change of [{ next: [null] }, { kind: 'approved' }, { schemaVersion: 2 },
    { revision: 0 }, { source: ' ' }, { text: 1 }])
    await assert.rejects(tool.execute('inspect', { mode, records: [{ ...records[0], ...change }] }),
      /records\[0\]/)
})
