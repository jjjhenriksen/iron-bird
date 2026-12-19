import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { traceProject } from './project-requirements-717.mjs'

async function build(root, name, expected) {
  const dir = join(root, name)
  execFileSync(process.execPath, [join(import.meta.dirname, '../plugins', name, 'build.mjs'), dir], { cwd: root })
  const json = file => JSON.parse(readFileSync(join(dir, file), 'utf8'))
  const pkg = json('package.json')
  const manifest = json('openclaw.plugin.json')
  const { default: plugin } = await import(pathToFileURL(join(dir, pkg.openclaw.extensions[0])))
  assert.equal(plugin.id, manifest.id)
  assert.equal(manifest.version, pkg.version)
  const tools = []
  plugin.register({ registerTool: tool => tools.push(tool) })
  assert.deepEqual(manifest.contracts.tools, [expected])
  assert.deepEqual(tools.map(tool => tool.name), [expected])
  return tools[0]
}

test('synthetic Project snapshot scopes a Requirements trace without rebinding foreign records', async t => {
  const root = mkdtempSync(join(tmpdir(), 'project-trace-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./entry.mjs"}}')
  writeFileSync(join(sdk, 'entry.mjs'), 'export const definePluginEntry = entry => entry')
  const preview = await build(root, 'project', 'iron_bird_preview_project')
  const trace = await build(root, 'requirements', 'iron_bird_trace_requirement')
  const pin = (id, revision) => ({ schemaVersion: 1, projectId: 'pump', id, revision })
  const input = (projectId, revision) => ({
    projectId, snapshotId: 'baseline', revision,
    fileJson: JSON.stringify({ ...pin('baseline', revision), projectId, name: 'Synthetic pump' })
  })
  const records = {
    answer: { ...pin('A', 1), words: 'Start within 200 ms when cold.' },
    requirement: { ...pin('R', 2), quantity: 'startup', condition: 'cold', unit: 'ms',
      method: 'test', comparator: '<=', limit: 200 },
    evidence: [{ ...pin('E', 4), requirement: pin('R', 2), design: pin('baseline', 3),
      method: 'test', outcome: 'pass' }]
  }
  const run = source => traceProject(preview, trace, source, records)
  const { details } = await run(input('pump', 3))
  assert.equal(details.projectId, 'pump')
  assert.equal(details.designId, 'baseline')
  assert.equal(details.designRevision, 3)
  assert.equal(details.rows[0].status, 'verified')
  assert.equal((await run(input('pump', '3'))).details.rows[0].status, 'stale')
  const foreign = input('other', 3)
  assert.equal((await preview.execute('control', foreign)).details.snapshot.projectId, 'other')
  const empty = { ...records, evidence: [] }
  assert.equal((await traceProject(preview, trace, input('pump', 3), empty)).details.rows[0].status, 'untested')
  await assert.rejects(traceProject(preview, trace, foreign, empty), /Invalid requirement snapshot/)

  await t.test('reject replayed preview pins before tracing Requirements', async () => {
    const cached = await preview.execute('cached', input('pump', 3))
    const forbidden = { execute() { assert.fail('Unexpected Requirements call') } }
    for (const change of [{ revision: 4 }, { revision: '3' }, { projectId: 'other' }, { snapshotId: 'new' }]) {
      const replay = { async execute(_, request) {
        Object.assign(request, input('pump', 3))
        return cached
      } }
      const source = { ...input('pump', 3), ...change }
      await assert.rejects(traceProject(replay, forbidden, source, records), /preview target/)
    }
  })

  await t.test('reject a verified Requirements reply for a different preview', async () => {
    const cached = await run(input('pump', 3))
    const replay = { execute: async () => cached }
    for (const revision of [4, '3'])
      await assert.rejects(traceProject(preview, replay, input('pump', revision), records), /trace target/)
    for (const change of [{ projectId: 'other' }, { designId: 'other' }]) {
      const mixed = { execute: async () => ({ details: { ...cached.details, ...change } }) }
      await assert.rejects(traceProject(preview, mixed, input('pump', 3), records), /trace target/)
    }
    assert.equal(await traceProject(preview, replay, input('pump', 3), records), cached)
  })

  await t.test('pending preview keeps the submitted design and failing evidence', async () => {
    const source = input('pump', 3)
    const submitted = structuredClone(records)
    submitted.evidence[0].outcome = 'fail'
    const deferred = { async execute(...args) {
      await Promise.resolve()
      return preview.execute(...args)
    } }
    const pending = traceProject(deferred, trace, source, submitted)
    submitted.evidence[0].outcome = 'pass'
    Object.assign(source, input('pump', 4))
    const original = (await pending).details
    assert.equal(original.designRevision, 3)
    assert.equal(original.rows[0].status, 'unresolved')
    assert.equal(original.rows[0].current[0].outcome, 'fail')
    const fresh = await traceProject(preview, trace, input('pump', 3), submitted)
    assert.equal(fresh.details.rows[0].status, 'verified')
  })
})
