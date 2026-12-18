import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

test('offline bridge uses only local presets and required Proof files', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'offline-bridge-'))
  for (const file of ['index.mjs', 'bridge.mjs', 'civil.json', 'education.json',
    '../../packages/proof/records.mjs', '../../packages/proof/inspection.mjs',
    '../../packages/proof/bridge-hold.mjs']) {
    const target = join(dir.path, 'templates/projects', file)
    mkdirSync(join(target, '..'), { recursive: true })
    copyFileSync(new URL(file, import.meta.url), target)
  }
  const { plan, request, ...results } = JSON.parse(execFileSync(process.execPath,
    ['templates/projects/bridge.mjs'], { cwd: dir.path, env: { PATH: '' }, encoding: 'utf8' }))
  assert.deepEqual(plan.protectedPolicy, { physicalRun: false })
  assert.ok(plan.defaults.artifacts.journal)
  assert.match(request, /supervised/)
  assert.deepEqual(results, {
    synthetic: true, photo: 'blocked', hold: 'accepted', uncertain: 'inconclusive', substitution: 'blocked'
  })
})
