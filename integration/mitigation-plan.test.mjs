import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mitigationPlan } from './mitigation-plan.mjs'

test('synthetic Risk to Test Stand handoff', async t => {
  const root = mkdtempSync(join(tmpdir(), 'mitigation-'))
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
  const risk = await load('risk', 'iron_bird_risk_inspect')
  const stand = await load('test-stand', 'iron_bird_reconcile_run')
  const scope = { projectId: 'synthetic-cart', revision: 2 }
  const mode = { ...scope, schemaVersion: 1, id: 'M' }
  const records = [
    ['M', 'mode', 'Signal lost', ['E']], ['E', 'effect', 'Drive continues', ['H']],
    ['H', 'hazard', 'Collision', ['C']], ['C', 'mitigation', 'Stop within 100 ms', []]
  ].map(([id, kind, text, next]) => ({ ...mode, id, kind, text, next, source: 'fixture' }))
  const retained = structuredClone({ mode, mitigation: records[3] })
  const plan = { ...scope, planId: 'P', runId: 'R', kind: 'simulation',
    specimen: 'cart-A', conditions: 'Drop signal', hold: 'held' }

  await t.test('one explicit criterion; no run even when cleared', async () => {
    for (const hold of ['held', 'cleared']) {
      const result = await mitigationPlan(risk, stand, retained, { mode, records }, { ...plan, hold })
      const { details, content } = result
      assert.deepEqual(details.criterion, { ...scope, modeId: 'M', mitigationId: 'C',
        verify: 'Stop within 100 ms', source: 'fixture' })
      assert.deepEqual(details.plan, { ...plan, hold,
        conditions: plan.conditions + '\nVerification criterion: ' + JSON.stringify(details.criterion) })
      assert.equal(details.status, 'not-run')
      assert.equal(details.residualRisk, 'unresolved')
      assert.equal(details.observation, undefined)
      assert.match(content[0].text, /Verification criterion: .*Stop within 100 ms/)
    }
  })

  await t.test('a returned plan cannot acquire a second criterion', async () => {
    const draft = { ...plan, conditions: 'Drop signal\nObserve cart' }
    const { details } = await mitigationPlan(risk, stand, retained, { mode, records }, draft)
    assert.equal(details.status, 'not-run')
    assert.equal(details.plan.conditions, draft.conditions + '\nVerification criterion: ' + JSON.stringify(details.criterion))
    let calls = 0
    const spy = { execute(...args) { calls++; return stand.execute(...args) } }
    for (const conditions of [details.plan.conditions, details.plan.conditions.replace('\nVerification', '\r  Verification')])
      await assert.rejects(mitigationPlan(risk, spy, retained, { mode, records },
        { ...details.plan, conditions }), /already bound/)
    assert.equal(calls, 0)
  })

  await t.test('reject in-place edits echoed by Test Stand as not-run', async () => {
    for (const edit of [{ conditions: 'Drop signal' }, { hold: 'cleared' }]) {
      const editingStand = {
        execute(id, input) {
          Object.assign(input.plan, edit)
          return stand.execute(id, input)
        }
      }
      await assert.rejects(mitigationPlan(risk, editingStand, retained, { mode, records }, plan),
        /Expected the pinned plan only/)
    }
  })

  await t.test('a replay cannot decide residual risk while planning a mitigation', async () => {
    const { details } = await risk.execute('trace', { mode, records })
    const forbidden = { execute() { assert.fail('Unexpected Test Stand call') } }
    for (const residualRisk of ['accepted', true, undefined]) {
      const trace = { ...details, residualRisk }
      if (residualRisk === undefined) delete trace.residualRisk
      const replay = { execute: () => ({ details: trace }) }
      await assert.rejects(mitigationPlan(replay, forbidden, retained, { mode, records }, plan),
        /Expected unresolved residual risk/)
    }
  })

  await t.test('a matching draft cannot legitimize a trace from another Risk mode or scope', async () => {
    const { details } = await risk.execute('trace', { mode, records })
    const forbidden = { execute() { assert.fail('Unexpected Test Stand call') } }
    for (const change of [{ modeId: 'other' }, { projectId: 'other' }, { revision: 3 }, { revision: '2' }]) {
      const trace = { ...details, ...change }
      const replay = { execute: () => ({ details: trace }) }
      const draft = { ...plan, projectId: trace.projectId, revision: trace.revision }
      await assert.rejects(mitigationPlan(replay, forbidden, retained, { mode, records }, draft),
        /Risk trace target/)
    }
  })

  await t.test('a cached Risk path cannot restore a removed link', async () => {
    const cached = await risk.execute('trace', { mode, records })
    const replay = { execute: () => cached }
    const forbidden = { execute() { assert.fail('Unexpected Test Stand call') } }
    for (const index of [0, 1, 2]) {
      const current = structuredClone({ mode, records })
      current.records[index].next = []
      const malformed = structuredClone(current)
      malformed.records[index].next = 'X' + records[index + 1].id
      let calls = 0
      const counted = { execute(...args) { calls++; return stand.execute(...args) } }
      await assert.rejects(mitigationPlan(replay, counted, retained, malformed, plan),
        /Stale or unreachable/)
      assert.equal(calls, 0)
      await assert.rejects(mitigationPlan(replay, forbidden, retained, current, plan),
        /Stale or unreachable/)
    }
    const result = await mitigationPlan(replay, stand, retained, { mode, records }, plan)
    assert.equal(result.details.status, 'not-run')
  })

  await t.test('reject changed pins or broken paths before handing off', async () => {
    const forbidden = { execute() { assert.fail('Unexpected Test Stand call') } }
    for (const change of [
      s => { s.records[3].text = 'Stop within 500 ms' },
      s => { s.records[3].source = 'replacement' },
      s => { s.records[3].next = ['new-evidence'] },
      s => { s.records[2].next = [] },
      s => { s.records.pop() },
      s => { for (const pin of [s.mode, ...s.records, s.plan]) pin.revision++ }
    ]) {
      const s = structuredClone({ mode, records, plan })
      change(s)
      await assert.rejects(mitigationPlan(risk, forbidden, retained,
        { mode: s.mode, records: s.records }, s.plan), /Stale or unreachable/)
    }
    await assert.rejects(mitigationPlan(risk, forbidden, retained, { mode, records },
      { ...plan, projectId: 'other' }), /Invalid plan scope/)
  })
})
