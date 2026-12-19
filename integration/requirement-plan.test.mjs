import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { requirementPlan } from './requirement-plan.mjs'

test('synthetic Requirements to Test Stand handoff', async t => {
  const root = mkdtempSync(join(tmpdir(), 'requirement-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./stub.mjs"}}')
  writeFileSync(join(sdk, 'stub.mjs'), 'export const definePluginEntry = entry => entry')
  async function load(name, expected) {
    const dir = join(root, name)
    const build = new URL('../plugins/' + name + '/build.mjs', import.meta.url)
    execFileSync(process.execPath, [fileURLToPath(build), dir])
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    const plugin = (await import(pathToFileURL(join(dir, pkg.openclaw.extensions[0])))).default
    const tools = []
    plugin.register({ registerTool: tool => tools.push(tool) })
    assert.deepEqual(tools.map(tool => tool.name), [expected])
    return tools[0]
  }
  const trace = await load('requirements', 'iron_bird_trace_requirement')
  const stand = await load('test-stand', 'iron_bird_reconcile_run')
  const pin = (id, revision) => ({ schemaVersion: 1, projectId: 'pump', id, revision })
  const records = {
    answer: { ...pin('A', 1), words: 'Start within 200 ms when cold.' },
    requirement: { ...pin('R', 2), quantity: 'startup', condition: 'cold', unit: 'ms',
      method: 'test', comparator: '<=', limit: 200 },
    design: pin('baseline', 3), evidence: []
  }
  const plan = { projectId: 'pump', revision: 3, planId: 'P', runId: 'run',
    kind: 'simulation', specimen: 'pump-A', conditions: 'Cold start', hold: 'held' }

  await t.test('preserve both revisions and hold without executing a run', async () => {
    const gap = { projectId: 'pump', designId: 'baseline', designRevision: 3,
      requirementId: 'R', revision: 2, method: 'test', status: 'untested' }
    for (const hold of ['held', 'cleared']) {
      const { details } = await requirementPlan(trace, stand, records, { ...plan, hold })
      assert.equal(details.status, 'not-run')
      assert.equal(details.observation, undefined)
      assert.deepEqual(details.plan, { ...plan, hold,
        conditions: 'Cold start\nSynthetic requirement gap: ' + JSON.stringify(gap) })
    }
  })

  const forbidden = { execute() { assert.fail('Unexpected Test Stand call') } }
  await t.test('reject a trace for another target before Test Stand', async () => {
    for (const [field, change] of [
      ['requirement', { revision: 1 }], ['requirement', { revision: '2' }],
      ['requirement', { id: 'other' }], ['requirement', { method: 'inspection' }],
      ['design', { id: 'other' }], ['design', { revision: 4 }]
    ]) {
      const cached = structuredClone(records)
      Object.assign(cached[field], change)
      const reply = await trace.execute('cached', cached)
      const replay = { execute: async () => reply }
      await assert.rejects(requirementPlan(replay, forbidden, records, plan), /trace target/)
    }
  })

  await t.test('a returned plan cannot acquire a second requirement revision', async () => {
    const fresh = { ...plan, conditions: 'Cold start\nNo load' }
    const { details } = await requirementPlan(trace, stand, records, fresh)
    assert.equal(details.status, 'not-run')
    assert.ok(details.plan.conditions.startsWith(fresh.conditions + '\n'))
    const next = structuredClone(records)
    next.requirement.revision++
    await assert.rejects(requirementPlan(trace, forbidden, next, details.plan), /already bound/)
    assert.equal((await requirementPlan(trace, stand, next, fresh)).details.status, 'not-run')
  })

  await t.test('reject foreign project, requirement revision and coerced or stale design pins', async () => {
    for (const change of [{ projectId: 'other' }, { revision: 2 }, { revision: 4 }, { revision: '3' }])
      await assert.rejects(requirementPlan(trace, forbidden, records, { ...plan, ...change }), /design scope/)
  })

  await t.test('a cached untested reply cannot hide current or stale checks', async () => {
    const cached = await trace.execute('cached', records)
    const replay = { execute: async () => cached }
    const check = { ...pin('E', 1), requirement: pin('R', 2),
      design: pin('baseline', 3), method: 'test', outcome: 'pass' }
    for (const change of [{}, { design: pin('baseline', 2) }, { requirement: pin('R', 1) }]) {
      const submitted = { ...records, evidence: [{ ...check, ...change }] }
      await assert.rejects(requirementPlan(replay, forbidden, submitted, plan), /submitted evidence/)
    }
    for (const change of [{ method: 'inspection' }, { design: pin('other', 3) }, { requirement: pin('S', 2) }]) {
      const unrelated = { ...records, evidence: [{ ...check, ...change }] }
      const { details } = await requirementPlan(trace, stand, unrelated, plan)
      assert.equal(details.status, 'not-run')
      assert.equal(details.plan.hold, 'held')
    }
  })

  await t.test('neither stale nor verified is untested', async () => {
    for (const revision of [2, 3]) {
      const evidence = [{ ...pin('E', 1), requirement: pin('R', 2),
        design: pin('baseline', revision), method: 'test', outcome: 'pass' }]
      await assert.rejects(requirementPlan(trace, forbidden, { ...records, evidence }, plan), /untested/)
    }
  })
})
