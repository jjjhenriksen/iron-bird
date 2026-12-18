import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { planDisagreements } from '../intelligence/paired-disagreement.mjs'
import { compareRecorded } from './trial-720.mjs'

test('frozen Test Stand recordings feed report-only Continuous Improvement', async t => {
  const root = mkdtempSync(join(tmpdir(), 'trial-720-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./stub.mjs"}}')
  writeFileSync(join(sdk, 'stub.mjs'), 'export const definePluginEntry = entry => entry')
  async function load(name, expected) {
    const dir = join(root, name)
    const build = join(import.meta.dirname, '../plugins', name, 'build.mjs')
    execFileSync(process.execPath, [build, dir])
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    const plugin = (await import(pathToFileURL(join(dir, pkg.openclaw.extensions[0])))).default
    const tools = []
    plugin.register({ registerTool: tool => tools.push(tool) })
    assert.deepEqual(tools.map(tool => tool.name), [expected])
    return tools[0]
  }
  const stand = await load('test-stand', 'iron_bird_reconcile_run')
  const improvement = await load('continuous-improvement', 'iron_bird_compare_trials')
  const cases = [{ id: 'c1', content: 'Synthetic beam load' }]
  const rubricPin = 'a'.repeat(64)
  const { pin } = planDisagreements([], cases, rubricPin)
  function fixture(runId, outcome) {
    const scope = { projectId: 'beam', planId: 'review', revision: 1, kind: 'simulation',
      specimen: 'beam-1', conditions: 'dry', runId }
    const source = 'log-' + runId
    const reading = JSON.stringify({ runId, source, revision: 'model-' + runId, pin, rubricPin,
      results: [{ id: 'c1', outcome }] })
    return { plan: { ...scope, hold: 'cleared' }, observation: { ...scope, source, reading,
      author: 'fixture-' + runId, recordedAt: '2026-12-18T10:00Z' } }
  }
  const a = fixture('A', 'wrong')
  const b = fixture('B', 'correct')
  const run = candidate => compareRecorded(stand, improvement, { cases, rubricPin }, a, candidate)
  const { details, content } = await run(b)
  assert.equal(details.paired, 1)
  assert.equal(details.delta, 1)
  assert.equal(details.pin, pin)
  assert.equal(details.rubricPin, rubricPin)
  assert.equal(details.promotion, undefined)
  assert.match(content[0].text, /no policy change/)

  async function reject(change, reason) {
    const candidate = structuredClone(b)
    change(candidate.plan, candidate.observation)
    await assert.rejects(run(candidate), reason)
  }
  await reject(p => { p.hold = 'held' }, /recorded trial/)
  await reject((p, o) => { p.conditions = o.conditions = 'wet' }, /criteria/)
  await reject((p, o) => { p.runId = o.runId = 'A' }, /Reused/)
  await reject((p, o) => { o.source = a.observation.source }, /Reused/)
  await reject((p, o) => { o.reading = a.observation.reading }, /Unbound/)
  for (const [field, reason] of [['rubricPin', /rubric/], ['pin', /pinned/]]) {
    await reject((p, o) => {
      o.reading = JSON.stringify({ ...JSON.parse(o.reading), [field]: 'b'.repeat(64) })
    }, reason)
  }
})
