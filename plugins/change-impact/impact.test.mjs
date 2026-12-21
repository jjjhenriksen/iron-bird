import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

test('standalone synthetic change impact', async t => {
  const root = mkdtempSync(join(tmpdir(), 'impact-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'impact')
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
  const projectId = 'bridge'
  const pin = (id, revision = 1) => ({ id, revision })
  const row = (kind, id, dep) => ({
    projectId, kind, ...pin(id), dependencies: [dep], status: 'accepted', reason: 'Synthetic baseline'
  })
  const component = pin('adhesive', 'A')
  const input = { projectId, component, nextRevision: 'B', records: [
    row('approval', 'signoff', pin('load')),
    row('test', 'calibration', pin('scale')),
    row('test', 'load', pin('strength')),
    row('requirement', 'strength', component)
  ] }
  await t.test('reopened panel agrees with tool and refuses wrong pins', async () => {
    const { inspect } = await import(pathToFileURL(join(dir, manifest.controlUi.entry)))
    const expected = (await tools[0].execute('synthetic', input)).details
    assert.deepEqual(inspect(JSON.stringify(input)), expected)
    const wrong = structuredClone(input)
    wrong.records[0].dependencies[0].revision = 9
    assert.throws(() => inspect(JSON.stringify(wrong)), /dependency pins/)
    assert.throws(() => inspect(JSON.stringify({ ...input, projectId: 'other' })), /project/)
    assert.throws(() => inspect('{"records":[],"records":[]}'), /compact/)
  })
  const run = overrides => tools[0].execute('synthetic', { ...input, ...overrides })
  await t.test('reject extra fields at every level before checking the change', async () => {
    for (const select of [x => x, x => x.component, x => x.records[0], x => x.records[0].dependencies[0]]) {
      const request = structuredClone(input)
      select(request).approved = true
      await assert.rejects(run(request), /Remove .*approved/)
    }
    await assert.rejects(run({ nextRevision: 'A', approved: true }), /Remove .*approved/)
  })
  await t.test('name missing fields, malformed entries and mixed projects', async () => {
    await assert.rejects(tools[0].execute('synthetic', {}), /Add .*projectId/)
    await assert.rejects(run({ component: null }), /component.*object/)
    await assert.rejects(run({ records: [null] }), /records\[0\].*object/)
    const record = structuredClone(input.records[0])
    record.projectId = 'other'
    await assert.rejects(run({ records: [record] }), /records\[0\].projectId.*project/)
    record.projectId = projectId
    delete record.dependencies[0].revision
    await assert.rejects(run({ records: [record] }), /Add .*dependencies\[0\].revision/)
  })
  await t.test('only the affected chain becomes stale, without writing back', async () => {
    const before = structuredClone(input)
    const { details, content } = await run({})
    assert.deepEqual(input, before)
    assert.deepEqual(details.affected.map(r => [r.kind, r.id, r.status, r.reason]), [
      ['approval', 'signoff', 'stale', 'Stale dependency: load'],
      ['test', 'load', 'stale', 'Stale dependency: strength'],
      ['requirement', 'strength', 'stale', 'Dependency changed: adhesive']
    ])
    assert.deepEqual(details.unchanged, [{
      kind: 'test', ...pin('calibration'), status: 'accepted', reason: 'Synthetic baseline'
    }])
    assert.match(content[0].text, /Synthetic preview: 3 affected.*no approval/)
  })
  await t.test('a lot change withdraws bond support but not the dimensional check', async () => {
    const bond = row('test', 'bond-shear', component)
    bond.reason = 'Coupon 7: 12 MPa on lot A'
    const claim = row('approval', 'bond', pin('bond-shear'))
    const dimensions = row('test', 'width', pin('drawing', 4))
    const records = [bond, claim, dimensions]
    const original = structuredClone(records)
    const { details, content } = await run({ records })
    assert.deepEqual(records, original)
    const [check, decision, width] = details.decisions
    assert.deepEqual(check.before, {
      status: 'accepted', reason: 'Coupon 7: 12 MPa on lot A', dependencies: [component]
    })
    assert.equal(check.after, 'stale')
    assert.deepEqual(check.nextObservation, {
      action: 'Record a fresh result', component: pin('adhesive', 'B')
    })
    assert.equal(decision.cause, 'bond-shear')
    assert.equal(decision.after, 'stale')
    assert.match(decision.nextObservation.action, /Review fresh supporting evidence/)
    assert.deepEqual(decision.nextObservation.component, pin('adhesive', 'B'))
    assert.equal(width.after, 'accepted')
    assert.equal(width.nextObservation, null)
    assert.match(content[0].text, /Coupon 7: 12 MPa on lot A/)

    // Replay with the same evidence pins; restore only the approval label.
    bond.status = check.after
    claim.status = decision.after
    const stale = await run({ records })
    claim.status = 'accepted'
    const relabeled = await run({ records })
    assert.deepEqual(relabeled.details.affected, stale.details.affected)
    assert.equal(relabeled.details.decisions[1].after, 'stale')
    assert.deepEqual(relabeled.details.decisions[0].nextObservation, check.nextObservation)
  })
  await t.test('previously stale evidence still propagates; unrelated not-run stays not-run', async () => {
    const records = structuredClone(input.records)
    records[3].status = 'stale'
    records[1].status = 'Not run'
    const { details } = await run({ records })
    assert.equal(details.affected.length, 3)
    assert.ok(details.affected.every(r => r.status === 'stale'))
    assert.equal(details.unchanged[0].status, 'Not run')
  })
  await t.test('reject no-op, scope drift, ambiguity and bad dependency pins', async () => {
    await assert.rejects(run({ nextRevision: 'A' }), /delta/)
    await assert.rejects(run({ projectId: 'other' }), /record/)
    await assert.rejects(run({ records: [...input.records, input.records[0]] }), /record/)
    await assert.rejects(run({ component: pin('adhesive', 'C') }), /pin mismatch/)
    await assert.rejects(run({ records: [row('test', 'load', pin('adhesive', 0))] }), /revision/)
  })
})
