import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import plugin, { exportEvidence, importEvidence } from './index.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
const first = { projectId: 'rig', revision: 1, id: 'a', source: 'bench', actor: 'team',
  mode: 'synthetic', content: '3 °C\n' }
const second = { ...first, id: '../b', source: 'simulation', content: '4 °C' }
const request = { projectId: 'rig', revision: 1, ids: ['../b', 'a'], records: [first, second] }

test('tool returns only selected records, in requested order, with exact UTF-8 pins', async () => {
  const tools = []
  plugin.register({ registerTool(value) { tools.push(value) } })
  const tool = tools.find(value => value.name === 'iron_bird_export_evidence')
  assert.equal(tool.name, 'iron_bird_export_evidence')
  const other = { ...first, content: 'excluded', actor: 'excluded' }
  const records = [{ ...other, projectId: 'peer' }, { ...other, revision: '1' },
    ...request.records, { ...other, id: 'sibling' }]
  const { details } = await tool.execute('local', { ...request, records })
  assert.deepEqual(details, exportEvidence(request))
  assert.doesNotMatch(JSON.stringify(details), /excluded/)
  const { bundle: { manifest, files }, manifestSha256 } = details
  assert.deepEqual(files, { 'evidence-1.txt': second.content, 'evidence-2.txt': first.content })
  assert.deepEqual(JSON.parse(manifest), { version: 1, mode: 'synthetic', projectId: 'rig',
    revision: 1, entries: [
      { id: '../b', source: 'simulation', actor: 'team', path: 'evidence-1.txt', sha256: digest(second.content) },
      { id: 'a', source: 'bench', actor: 'team', path: 'evidence-2.txt', sha256: digest(first.content) }
    ] })
  assert.equal(digest(manifest), manifestSha256)
  const changed = exportEvidence({ ...request, records: [first, { ...second, content: second.content + 'x' }] })
  assert.notEqual(changed.manifestSha256, manifestSha256)
})

test('no default, partial, ambiguous or expanded scope', () => {
  for (const patch of [{ ids: [] }, { ids: ['a', 'a'] }, { ids: [' '] }, { projectId: '' },
    { revision: 0 }, { tenant: 'extra' }, { records: [first] }, { records: [first, second, first] }])
    assert.throws(() => exportEvidence({ ...request, ...patch }))
})

test('reject selected records without synthetic provenance or with undeclared fields', () => {
  for (const patch of [{ mode: 'live' }, { actor: '' }, { source: null }, { content: {} }, { extra: 'x' }])
    assert.throws(() => exportEvidence({ ...request, records: [first, { ...second, ...patch }] }), /synthetic/)
})

function lab() {
  const { bundle, manifestSha256 } = exportEvidence(request)
  return { projectId: 'rig', revision: 1, bundle, expectedManifestSha256: manifestSha256,
    provenance: [second, first].map(({ id, actor, source }) => ({ id, actor, source })) }
}

function receiver() {
  const tools = new Map()
  plugin.register({ registerTool(tool) { tools.set(tool.name, tool) } })
  return args => tools.get('iron_bird_import_evidence').execute('local', args)
}

test('lab round trip preserves declared provenance and grants no approval', async () => {
  const input = lab()
  const { details, content } = await receiver()(input)
  assert.deepEqual(details.records, [second, first])
  assert.equal(details.approved, false)
  assert.match(content[0].text, /Unapproved/)
  assert.deepEqual(input, lab())
})

async function refused(input, pattern) {
  assert.throws(() => importEvidence(input), pattern)
  const receive = receiver()
  const before = await receive(lab())
  const result = await receive(input)
  assert.equal(result.isError, true)
  assert.deepEqual(result.details, { status:'blocked', approved:false })
  assert.match(result.content[0].text, /separately saved/)
  assert.doesNotMatch(JSON.stringify(result), /DO-NOT-ECHO/)
  assert.deepEqual(await receive(lab()), before)
}

test('valid digest cannot override independent target or provenance', async () => {
  for (const patch of [{ projectId: 'peer' }, { revision: '1' }, { revision: 2 }])
    await refused({ ...lab(), ...patch }, /Scope/)
  for (const patch of [{ actor: 'other' }, { source: 'other' }, { id: 'other' }, { actor: '' }]) {
    const input = lab()
    Object.assign(input.provenance[0], patch)
    if (patch.actor === '') await assert.rejects(receiver()(input))
    else await refused(input, /Scope/)
  }
})

test('reject changed manifest, content, extra or missing files and repinned approval', async () => {
  const input = lab()
  input.bundle.manifest += ' '
  await refused(input, /Manifest digest/)
  for (const change of [f => { f['evidence-2.txt'] += 'DO-NOT-ECHO' }, f => { f.extra = 'x' },
    f => { delete f['evidence-1.txt'] }]) {
    const bad = lab()
    change(bad.bundle.files)
    await refused(bad, /Scope|inventory|Missing file/)
  }
  input.bundle.manifest = JSON.stringify({ ...JSON.parse(input.bundle.manifest), approved: true })
  input.expectedManifestSha256 = digest(input.bundle.manifest)
  await refused(input, /Scope/)
})

test('packaged local comparison matches Node and rejects altered inputs', async t => {
  const { mkdtempSync, rmSync, readFileSync } = await import('node:fs')
  const { execFileSync } = await import('node:child_process')
  const { tmpdir } = await import('node:os')
  const { fileURLToPath, pathToFileURL } = await import('node:url')
  const root = mkdtempSync(tmpdir() + '/exchange-')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = root + '/pkg/'
  execFileSync(process.execPath, [fileURLToPath(new URL('build.mjs', import.meta.url)), dir])
  const config = JSON.parse(readFileSync(dir + 'openclaw.plugin.json'))
  const panel = await import(pathToFileURL(dir + config.controlUi.entry))
  assert.equal(panel.default.id, plugin.id)
  assert.match(readFileSync(dir + config.controlUi.styles[0], 'utf8'), /data:image\/webp/)
  const { bundle, manifestSha256 } = exportEvidence(request)
  const criteria = { projectId: 'rig', revision: 1, expectedManifestSha256: manifestSha256,
    provenance: [second, first].map(({ id, actor, source }) => ({ id, actor, source })) }
  const check = (data, pins) => panel.compare(JSON.stringify(data), JSON.stringify(pins))
  const { importEvidence } = await import('./index.mjs')
  assert.deepEqual(await check(bundle, criteria), importEvidence({ ...criteria, bundle }))
  for (const change of [{ revision: '1' }, { projectId: 'other' }, { bundle },
    { provenance: criteria.provenance.toReversed() }, { expectedManifestSha256: 'wrong' }])
    await assert.rejects(check(bundle, { ...criteria, ...change }))
  await assert.rejects(panel.compare(JSON.stringify(bundle), '{"revision":3,' + JSON.stringify(criteria).slice(1)))
  await assert.rejects(check({ ...bundle, manifest: bundle.manifest + ' ' }, criteria))
  bundle.files['evidence-1.txt'] += '\n'
  await assert.rejects(check(bundle, criteria))
})
