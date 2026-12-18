import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

test('standalone synthetic edition comparison', async t => {
  const root = mkdtempSync(join(tmpdir(), 'watch-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, "watch")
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
  const cite = (id, edition = 'A', document = 'Spec') => JSON.stringify([document, edition, id])
  snapshot.claims[0].standards = [cite('2'), cite('2'), cite('3')]
  snapshot.claims.push({ ...snapshot.claims[0], id: 'other',
    standards: [cite('20'), cite('2', 'B'), cite('2', 'A', 'Other'), 'Spec A §2'] })
  snapshot.evidence.push({ ...snapshot.evidence[0], id: 'E2', claimId: 'other' })
  snapshot.decisions.push({ ...snapshot.decisions[0], id: 'D2', claimId: 'other',
    argument: { ...snapshot.decisions[0].argument, evidenceId: 'E2' } })
  const baseline = { edition: 'A', clauses: ['2', '20', '3'].map(id => ({ id, text: '100 ticks' })) }
  const candidate = { edition: 'B', clauses: [baseline.clauses[1], { id: '2', text: '90 ticks' }] }
  const input = { snapshot, document: 'Spec', baseline, candidate }
  const run = overrides => tools[0].execute('fixture', { ...input, ...overrides })
  const before = structuredClone(input)
  const result = await run({})
  const pin = { decision: 'D', revision: 1, claim: 'C', claimRevision: 1 }
  assert.deepEqual(result.details.affected, [
    { ...pin, reference: ['Spec', 'A', '2'], reason: 'changed' },
    { ...pin, reference: ['Spec', 'A', '3'], reason: 'removed' }
  ])
  assert.match(result.content[0].text, /Synthetic.*no compliance assessment/)
  assert.deepEqual(input, before)
  const same = await run({ candidate: { ...baseline, edition: 'B' } })
  assert.deepEqual(same.details.affected, [])
  await assert.rejects(run({ candidate: baseline }), /distinct/)
  await assert.rejects(run({ candidate: { ...candidate, clauses: [...candidate.clauses, candidate.clauses[0]] } }), /duplicate/)
  snapshot.decisions[0].claimRevision = 2
  await assert.rejects(run({}), /reference/)
})
