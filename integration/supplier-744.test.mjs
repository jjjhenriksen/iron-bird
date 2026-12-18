import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { exportEvidence } from '../plugins/evidence-exchange/index.mjs'
import { replaySupplier } from './supplier-744.mjs'

function lab({ revision = 'C', baseline = 'P2-C', fluid = 'pass', actor = 'lab' } = {}) {
  const scope = { projectId: 'P2', revision }
  const ids = fluid === null ? ['D1'] : ['D1', 'F1']
  const provenance = ids.map(id => ({ id, actor, source: 'bench' }))
  const records = provenance.map(row => ({
    ...row, ...scope, mode: 'synthetic',
    content: JSON.stringify({ id: row.id, kind: row.id === 'D1' ? 'drawing' : 'fluid',
      baseline, lot: 'B-7', date: '2026-12-18', result: row.id === 'D1' ? 'pass' : fluid })
  }))
  const { bundle, manifestSha256 } = exportEvidence({ ...scope, ids, records })
  return { provenance, bundle, expectedManifestSha256: manifestSha256 }
}

test('S1 replays the independent rationale without carrying forward seal A verification', async t => {
  const root = mkdtempSync(join(tmpdir(), 'supplier-744-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'impact')
  execFileSync(process.execPath, [join(import.meta.dirname, '../plugins/change-impact/build.mjs'), dir])
  const sdk = join(root, 'node_modules/openclaw')
  mkdirSync(sdk, { recursive: true })
  writeFileSync(join(sdk, 'package.json'), '{"exports":{"./plugin-sdk/plugin-entry":"./stub.mjs"}}')
  writeFileSync(join(sdk, 'stub.mjs'), 'export const definePluginEntry = entry => entry')
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const plugin = (await import(pathToFileURL(join(dir, pkg.openclaw.extensions[0])))).default
  const tools = new Map()
  plugin.register({ registerTool(tool) { tools.set(tool.name, tool) } })
  const run = input => replaySupplier(tools.get('iron_bird_preview_change_impact'), input, 'engineer')
  for (const fluid of [null, 'fail', 'pass']) {
    const input = lab({ fluid })
    const saved = JSON.stringify(input)
    const replay = await run(input)
    assert.deepEqual(await run(JSON.parse(saved)), replay)
    assert.equal(replay.prior.status, 'stale')
    assert.equal(replay.approved, false)
    if (fluid === 'pass') {
      assert.deepEqual(replay.outcome, { decision: 'accept', scope: 'P2-C/B-7', reports: ['D1', 'F1'] })
      assert.match(replay.reason, /D1 and F1 pass/)
    } else {
      assert.deepEqual(replay.outcome, { decision: 'hold', need: 'fluid' })
      assert.match(replay.reason, /Require passing fluid/)
    }
  }
  await assert.rejects(run({ ...lab(), revision: 'D' }), /Scope/)
  await assert.rejects(run(lab({ revision: 'D' })), /Scope/)
  await assert.rejects(run(lab({ baseline: 'P2-D' })), /outside S1/)
  await assert.rejects(run(lab({ actor: 'engineer' })), /Independent/)
})
