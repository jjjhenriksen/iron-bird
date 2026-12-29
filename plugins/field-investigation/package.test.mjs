import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

async function packagedTools(t) {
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
  return tools
}

test('isolated field tools preserve evidence gaps', async t => {
  const [baseline, cohort] = await packagedTools(t)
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

test('packaged cause sheet preserves both independently pinned accounts without a verdict', async t => {
  const [, , worksheet] = await packagedTools(t)
  assert.equal(worksheet.name, 'iron_bird_field_cause_sheet')
  const base = { schemaVersion: 1, projectId: 'P', claimId: 'T', claimRevision: 2 }
  const request = {
    synthetic: true,
    test: { schemaVersion: 1, projectId: 'P', id: 'T', revision: 2, synthetic: true,
      statement: 'Rotation came first', scope: 'Joint A' },
    accounts: [
      { ...base, id: 'L', revision: 3, status: 'sufficient', author: 'A', source: 'Left camera',
        result: 'Twist first', hypothesis: 'Twist caused separation', prediction: 'Rotation before gap' },
      { ...base, id: 'R', revision: 'B', status: 'contradicted', author: 'B', source: 'Right camera',
        result: 'Gap first', hypothesis: 'Separation freed joint', prediction: 'Gap before rotation' }
    ],
    check: { owner: 'Observer', observation: 'Compare synchronized frames' },
    pins: { projectId: 'P', id: 'T', revision: 2,
      sources: [{ id: 'R', revision: 'B' }, { id: 'L', revision: 3 }] }
  }
  for (const reverse of [false, true]) {
    const input = JSON.parse(JSON.stringify(request))
    if (reverse) input.accounts.reverse()
    const before = structuredClone(input)
    const { details, content } = await worksheet.execute('test', input)
    assert.deepEqual(input, before)
    assert.deepEqual(details, { test: before.test, accounts: before.accounts, status: 'disputed',
      nextCheck: { ...before.check, execution: 'not-run' } })
    for (const value of ['Synthetic test: disputed. Neither explanation is established.',
      'No release or disposition.', 'P / T revision 2: Rotation came first', 'Scope: Joint A',
      'L revision 3 — A, Left camera', 'R revision "B" — B, Right camera',
      'Proposed observation (not-run) — Observer: Compare synchronized frames',
      ...input.accounts.flatMap(row => ['Reported (' + row.status + '): ' + row.result,
        'Hypothesis: ' + row.hypothesis, 'Prediction: ' + row.prediction])])
      assert.ok(content[0].text.includes(value), value)
    input.accounts[0].result = 'edited'
    assert.deepEqual(details.accounts, before.accounts)
  }

  for (const change of [
    x => { x.synthetic = false }, x => { x.test.synthetic = false },
    x => { x.pins.projectId = 'foreign' }, x => { x.pins.id = 'other' },
    x => { x.pins.revision = 1 }, x => { x.pins.sources[1].revision = '3' },
    x => { x.pins.sources[0].id = 'unknown' }, x => { x.pins.sources.pop() },
    x => { x.pins.sources.push({ id: 'R', revision: 'B' }) },
    x => { x.pins.sources[0].verdict = 'resolved' }, x => { delete x.pins },
    x => { x.pins.sources = new Map() }, x => { x.accounts.pop() },
    x => { x.accounts = [] }, x => { x.accounts.push(x.accounts[0]) },
    x => { x.accounts[1] = x.accounts[0] }, x => { x.accounts[1].status = 'sufficient' },
    x => { x.accounts[1].projectId = 'other' }, x => { x.accounts[1].claimRevision = 1 },
    x => { x.accounts[1].revision = 'C' }, x => { x.accounts[0].source = ' ' },
    x => { delete x.accounts[1].author }, x => { x.check.owner = '' }, x => { x.check.observation = ' ' },
    x => { x.accounts[1].hypothesis = ' TWIST CAUSED SEPARATION ' },
    x => { x.accounts[1].prediction = ' ROTATION BEFORE GAP ' },
    x => { x.verdict = 'resolved' }, x => { x.test.rootCause = 'twist' },
    x => { x.accounts[0].verdict = 'accepted' }, x => { x.check.execution = 'passed' }
  ]) {
    const input = structuredClone(request)
    change(input)
    await assert.rejects(worksheet.execute('test', input), TypeError, String(change))
  }
  // Keep input errors distinct from server errors at the Gateway boundary.
  const stale = structuredClone(request)
  stale.pins.sources[1].revision = 4
  stale.accounts[0].result = 'untrusted-marker'
  await assert.rejects(worksheet.execute('test', stale), error => {
    assert.ok(error instanceof TypeError)
    assert.equal(error.name, 'ToolInputError')
    assert.equal(error.status, 400)
    assert.match(error.message, /blocked.*independent source pins/i)
    assert.doesNotMatch(JSON.stringify(error) + error.message, /untrusted-marker|Left camera|Rotation came first/)
    return true
  })
  assert.equal((await worksheet.execute('test', request)).details.status, 'disputed')
  const duplicate = structuredClone(request)
  duplicate.pins.sources[1].id = 'R'
  await assert.rejects(worksheet.execute('test', duplicate), /Duplicate source pin/)
})
