import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

test('isolated field tools preserve evidence gaps', async t => {
  const root = mkdtempSync(join(tmpdir(), 'field-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, "field")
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
  const [baseline, cohort] = tools
  const run = async (tool, input) => {
    const before = structuredClone(input)
    const result = await tool.execute('test', input)
    assert.deepEqual(input, before)
    assert.match(result.content[0].text, /Synthetic.*No release/)
    return result.details.status
  }
  const approved = { projectId: 'synthetic', id: 'unit', revision: 1 }
  const snapshot = { ...approved, schemaVersion: 1, parent: null,
    text: JSON.stringify({ components: [{ id: 'sensor', revision: 'A' }] }) }
  const row = { slot: 'left', specimenId: 'S0', serial: 0, installedAt: 2, removedAt: null, design: approved }
  const incident = { synthetic: true, designs: [snapshot], history: [row],
    query: { slot: 'left', at: 8, serial: 0, approved } }
  assert.equal(await run(baseline, incident), 'matched')
  incident.history.push({ ...row, specimenId: 'S9', serial: 9 })
  assert.equal(await run(baseline, incident), 'ambiguous')
  await assert.rejects(run(baseline, { ...incident, synthetic: false }), /synthetic/)
  await assert.rejects(run(baseline, { ...incident, history: {} }), /history/)
  const design = { schemaVersion: 1, projectId: 'synthetic', id: 'housing', revision: 2 }
  const bore = { ...design, id: 'bore', method: 'measurement' }
  const scope = { projectId: 'synthetic', designId: 'housing', designRevision: 2,
    serial: 1, failureId: 'F1', characteristic: 'bore', revision: 2 }
  const pin = { id: 'C1', scope, rootCause: 'Wrong gauge selection',
    correction: 'Replace gauge', prevention: 'Check gauge ID before use', completedAt: 4 }
  const action = { ...pin, serial: 1, failureId: 'F1' }
  const criterion = { rule: 'all-pass', serials: [3, 4], action: pin }
  const unit = serial => ({ serial, id: 'I' + serial, action: pin, builtAt: 5, observedAt: 6,
    criterion: structuredClone(criterion), outcome: 'pass' })
  const review = { synthetic: true, design, critical: [bore], action, criterion,
    assignments: [{ design, requirement: bore, method: bore.method, instrument: 'gauge', samplingRule: 'every item' }],
    failure: { serial: 1, id: 'F1', characteristic: 'bore' }, observations: [unit(3)] }
  assert.equal(await run(cohort, review), 'inconclusive')
  review.observations.push(unit(4))
  assert.equal(await run(cohort, review), 'passed')
  for (const [change, expected] of [
    [{ outcome: 'fail' }, 'failed'], [{ id: 'I3' }, 'inconclusive'],
    [{ builtAt: 4 }, 'inconclusive'], [{ serial: 3 }, 'inconclusive'],
    [{ action: { ...pin, correction: 'stale' } }, 'inconclusive']
  ]) {
    assert.equal(await run(cohort, { ...review, observations: [unit(3), { ...unit(4), ...change }] }), expected)
  }
  assert.equal(await run(cohort, { ...review, observations: [] }), 'inconclusive')
  for (const [key, value] of Object.entries({
    projectId: 'other', designRevision: 9, characteristic: 'other',
    scope: { ...scope, projectId: 'other' }
  })) {
    await assert.rejects(run(cohort, { ...review, observations: [unit(3), { ...unit(4), [key]: value }] }),
      new RegExp('Unexpected cohort observation field: ' + key))
  }
  await assert.rejects(run(cohort, { ...review, observations: [null] }), /observations/)
  await assert.rejects(run(cohort, { ...review, release: true }), /synthetic/)
})
