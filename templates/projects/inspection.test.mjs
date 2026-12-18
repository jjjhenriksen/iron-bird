import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

test('offline inspection uses only local presets and required Proof files', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'offline-inspection-'))
  for (const file of ['index.mjs', 'inspection.mjs', 'mechanical.json',
    '../../packages/proof/records.mjs', '../../packages/proof/inspection.mjs']) {
    const target = join(dir.path, 'templates/projects', file)
    mkdirSync(join(target, '..'), { recursive: true })
    copyFileSync(new URL(file, import.meta.url), target)
  }
  const { plan, request, ...results } = JSON.parse(execFileSync(process.execPath,
    ['templates/projects/inspection.mjs'], { cwd: dir.path, env: { PATH: '' }, encoding: 'utf8' }))
  assert.deepEqual(plan.protectedPolicy, { release: false })
  assert.ok(plan.defaults.artifacts.drawing)
  assert.match(request, /uncertainty/)
  assert.deepEqual(results, {
    synthetic: true, missing: 'blocked', first: 'inconclusive', repeat: 'accepted', transfer: 'blocked'
  })
})
