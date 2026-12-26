import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { discoverPlugins } from '../registry.mjs'
import { loadCompatible } from '../contracts.mjs'

async function packagedTool(t) {
  const root = mkdtempSync(join(tmpdir(), 'requirements-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'requirements')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), dir], { cwd: root })
  writeFileSync(join(root, 'registry.json'), '["requirements"]')
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./entry.mjs"}}')
  writeFileSync(join(sdk, 'entry.mjs'), 'export const definePluginEntry = entry => entry')
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const { manifest } = loadCompatible(discoverPlugins(root), 'iron-bird-requirements', ['1.0.0'], x => x)
  assert.equal(manifest.version, pkg.version)
  assert.equal(manifest.id, pkg.name)
  const { default: plugin } = await import(pathToFileURL(join(dir, pkg.openclaw.extensions[0])))
  assert.equal(plugin.id, manifest.id)
  const tools = []
  plugin.register({ registerTool: tool => tools.push(tool) })
  assert.deepEqual(tools.map(tool => tool.name), ['iron_bird_trace_requirement'])
  assert.deepEqual(manifest.contracts.tools, [tools[0].name])
  return tools[0]
}

async function isolated(t) {
  const tool = await packagedTool(t)
  return (evidence, overrides = {}) => tool.execute('synthetic', { answer, requirement, design, evidence, ...overrides })
}

const pin = (id, revision) => ({ schemaVersion: 1, projectId: 'fixture', id, revision })
const answer = { ...pin('A', 1), words: 'Start within 200 ms when cold.' }
const requirement = { ...pin('R', 2), method: 'test', quantity: 'startup', unit: 'ms',
  limit: 200, comparator: '<=', condition: 'cold' }
const design = pin('D', 3)
const check = { ...pin('E', 7), requirement: pin('R', 2), design, method: 'test', outcome: 'pass' }

test('standalone trace retains exact source, requirement, design and evidence revisions', async t => {
  const trace = await isolated(t)
  const { details, content } = await trace([check])
  assert.equal(details.synthetic, true)
  assert.deepEqual(details.draft.source, answer)
  assert.deepEqual(details.rows, [{ id: 'R', revision: 2, method: 'test', status: 'verified',
    current: [{ id: 'E', revision: 7, outcome: 'pass', requirementRevision: 2, designRevision: 3 }],
    stale: [] }])
  assert.match(content[0].text, /Synthetic.*"R"@2.*"D"@3.*"E"@7/)
})

test('missing, stale, conflicting and foreign checks cannot supply a pass', async t => {
  const trace = await isolated(t)
  const row = async evidence => (await trace(evidence)).details.rows[0]
  assert.equal((await row([])).status, 'untested')
  assert.equal((await row([{ ...check, method: 'inspection' }])).status, 'untested')
  for (const change of [{ requirement: pin('R', 1) }, { requirement: pin('R', '2') }, { design: pin('D', 2) }]) {
    const result = await row([{ ...check, ...change }])
    assert.equal(result.status, 'stale')
    assert.deepEqual(result.current, [])
    assert.equal(result.stale[0].revision, 7)
  }
  for (const outcome of ['fail', 'inconclusive', 'blocked'])
    assert.equal((await row([check, { ...check, id: 'other', outcome }])).status, 'unresolved')
  await assert.rejects(trace([{ ...check, projectId: 'foreign' }]), /Invalid evidence/)
})

test('visible stale checks identify the exact revisions they targeted', async t => {
  const trace = await isolated(t)
  for (const [r, d, expected] of [[1, 3, '"R"@1 on "D"@3'], [2, 1, '"R"@2 on "D"@1'],
    ['2', 3, '"R"@"2" on "D"@3']]) {
    const stale = { ...check, requirement: pin('R', r), design: pin('D', d) }
    const { content, details } = await trace([check, { ...stale, id: 'old' }])
    assert.equal(details.rows[0].status, 'verified')
    assert.ok(content[0].text.includes('Current: "E"@7 pass. Stale: "old"@7 pass for ' + expected))
  }
})

test('sample comparison respects boundaries without supplying evidence', async t => {
  const trace = await isolated(t)
  const sample = { ...pin('R', 2), quantity: 'startup', unit: 'ms', condition: 'cold', value: 200 }
  assert.equal(Object.hasOwn((await trace([])).details, 'comparison'), false)
  for (const comparator of ['<=', '<', '>=', '>']) {
    const { details, content } = await trace([], { sample, requirement: { ...requirement, comparator } })
    const meetsCriterion = comparator.endsWith('=')
    assert.deepEqual(details.comparison, { value: 200, meetsCriterion })
    assert.equal(details.rows[0].status, 'untested')
    assert.ok(content[0].text.includes(meetsCriterion ? '(met)' : '(not met)'))
  }
  const result = await trace([check], { sample: { ...sample, value: 201 } })
  assert.equal(result.details.comparison.meetsCriterion, false)
  assert.equal(result.details.rows[0].status, 'verified')
  for (const change of [{ revision: '2' }, { revision: 1 }, { id: 'other' }, { projectId: 'other' },
    { unit: 's' }, { quantity: 'mass' }, { condition: 'warm' }, { schemaVersion: 2 },
    { value: Infinity }, { value: '200' }, { approval: true }])
    await assert.rejects(trace([], { sample: { ...sample, ...change } }), TypeError)
})

test('closed bounds compare both endpoints without supplying evidence', async t => {
  const trace = await isolated(t)
  const interval = { ...pin('R', 2), design, quantity: 'startup', unit: 'ms', condition: 'cold',
    lower: 199, upper: 201 }
  for (const [comparator, lower, upper, outcome] of [
    ['<=', 199, 201, 'inconclusive'], ['<=', 199, 200, 'met'], ['<', 199, 200, 'inconclusive'],
    ['>', 199, 200, 'not met'], ['>=', 200, 201, 'met'], ['>', 200, 201, 'inconclusive'],
    ['<', 200, 200, 'not met'], ['>=', 200, 200, 'met']
  ]) {
    const { details, content } = await trace([], { requirement: { ...requirement, comparator },
      interval: { ...interval, lower, upper } })
    assert.deepEqual(details.bounds, { lower, upper, outcome })
    assert.equal(details.rows[0].status, 'untested')
    assert.ok(content[0].text.includes('Interval only (not evidence)'))
    assert.ok(content[0].text.includes('(' + outcome + ')'))
  }
  assert.deepEqual((await trace([check], { interval })).details.rows, (await trace([check])).details.rows)
  for (const change of [{ lower: 202 }, { upper: Infinity }, { lower: NaN }, { unit: 's' },
    { condition: 'warm' }, { quantity: 'mass' }, { revision: '2' }, { id: 'other' }, { projectId: 'Q' },
    { design: pin('D', 2) }, { design: pin('X', 3) }, { design: null }, { outcome: 'accepted' }])
    await assert.rejects(trace([], { interval: { ...interval, ...change } }), TypeError)
  await assert.rejects(trace([], { interval, sample: {} }), /Choose/)
})

test('packaged panel registers and shares the trace calculation with chat', async t => {
  const root = mkdtempSync(join(tmpdir(), 'panel-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'requirements')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), dir])
  const manifest = JSON.parse(readFileSync(join(dir, 'openclaw.plugin.json'), 'utf8'))
  const entry = pathToFileURL(join(dir, manifest.controlUi.entry))
  const { default: plugin, decimal } = await import(entry)
  for (const key of ['lower', 'upper', 'limit']) {
    for (const value of ['200.000000000000001', '199.999999999999999', '9007199254740993'])
      assert.throws(() => decimal(value, key), /precision/)
    assert.equal(decimal('+0200.000', key), 200)
    assert.equal(decimal('-.1250', key), -0.125)
  }
  assert.equal(plugin.id, manifest.id)
  let panel
  plugin.activate({ ui: { registerPanel(value) { panel = value } } })
  assert.equal(panel.label, 'Requirements')
  const css = readFileSync(join(dir, manifest.controlUi.styles[0]), 'utf8')
  assert.ok(css.includes('data:image/webp;base64,' +
    readFileSync(join(import.meta.dirname, 'requirements.webp')).toString('base64')))
  assert.match(css, /data:font\/otf/)
  assert.match(css, /data:image\/svg/)
  const { tool } = await import(new URL('./trace.mjs', entry))
  const chat = await isolated(t)
  for (const upper of [200, 201, 198]) {
    const interval = { ...pin('R', 2), design, quantity: 'startup', unit: 'ms', condition: 'cold',
      lower: 199, upper }
    const run = () => tool.execute('panel', { answer, requirement, design, evidence: [], interval })
    if (upper < 199) await assert.rejects(run(), TypeError)
    else assert.deepEqual(await run(), await chat([], { interval }))
  }
})

test('packaged draft keeps the supplied method without creating evidence', async t => {
  const trace = await isolated(t)
  for (const method of ['test', 'inspection']) {
    const input = Object.freeze({ ...requirement, method })
    const { details } = await trace([], { requirement: input })
    assert.equal(details.draft.method, method)
    assert.deepEqual(details.draft.source, answer)
    assert.equal(details.draft.id, input.id)
    assert.equal(details.draft.revision, input.revision)
    assert.equal(details.draft.projectId, input.projectId)
    assert.equal(details.rows[0].status, 'untested')
  }
  const missing = { ...requirement }
  delete missing.method
  for (const input of [missing, { ...requirement, method: ' ' }])
    await assert.rejects(trace([], { requirement: input }), /Missing method/)
  await assert.rejects(trace([], { requirement: { ...requirement, method: undefined } }), /Invalid portable JSON/)
})

test('direct calls explain how to correct a non-object Requirements request', async t => {
  const tool = await packagedTool(t)
  for (const input of [null, undefined, [], 0, true, 'trace'])
    await assert.rejects(tool.execute('synthetic', input), {
      name: 'TypeError', message: 'Provide a Requirements request object.'
    })
  const { details } = await tool.execute('synthetic', { answer, requirement, design, evidence: [check] })
  assert.equal(details.rows[0].status, 'verified')
})
