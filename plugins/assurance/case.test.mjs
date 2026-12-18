import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

test('standalone disclosed case, broken link and incompatible records', async t => {
  const root = mkdtempSync(join(tmpdir(), 'case-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'case')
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
  const row = id => ({ schemaVersion: 1, projectId: 'P', id, revision: 1 })
  const provenance = { claimId: 'C', claimRevision: 1, author: 'R', source: 'synthetic', recordedAt: '2026-12-17T10:00Z' }
  const snapshot = {
    ...row('S'), name: 'Replay', configurations: [], dependencies: [],
    claims: [{ ...row('C'), statement: 'Under 100 ticks', scope: 'B', assumptions: ['same start'], limits: [] }],
    evidence: [{ ...row('E'), ...provenance, result: '94 ticks' }],
    decisions: [{ ...row('D'), ...provenance, decision: 'provisional',
      argument: { premise: 'same start', reasoning: '94 below 100', evidenceId: 'E', evidenceRevision: 1 },
      objection: { premise: 'same start', reason: 'initial state unknown' } }]
  }
  const input = { snapshot, projectId: 'P', snapshotId: 'S', snapshotRevision: 1, decisionId: 'D', decisionRevision: 1 }
  const run = overrides => tools[0].execute('fixture', { ...input, ...overrides })
  const before = structuredClone(input)
  const result = await run({})
  for (const phrase of ['Under 100 ticks', '94 below 100', 'initial state unknown', '94 ticks', 'synthetic'])
    assert.ok(result.content[0].text.includes(phrase))
  assert.deepEqual(input, before)
  const broken = await run({ snapshot: { ...snapshot, evidence: [] } })
  assert.deepEqual(broken.details.missing, { id: 'E', revision: 1 })
  assert.equal(broken.details.history, undefined)
  await assert.rejects(run({ snapshotRevision: '1' }), /pin mismatch/)
  await assert.rejects(run({ decisionRevision: 2 }), /pin mismatch/)
  await assert.rejects(run({ snapshot: { ...snapshot, schemaVersion: 2 } }), /schemaVersion/)
  snapshot.evidence[0].revision = 2
  await assert.rejects(run({}), /reference/)
  snapshot.claims[0].schemaVersion = 2
  snapshot.evidence = []
  await assert.rejects(run({}), /schemaVersion/)
})
