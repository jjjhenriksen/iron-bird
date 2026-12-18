import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, appendFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

test('offline Lean receipt binds the exact packaged guard and requires the pinned checker', t => {
  const root = mkdtempSync(join(tmpdir(), 'ib-lean-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'workbench')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), dir])
  const file = join(dir, 'dist/Guard.lean')
  const run = env => JSON.parse(execFileSync(process.execPath, [join(dir, 'dist/lean.mjs')], { env }))
  const absent = run({ HOME: root, USERPROFILE: root })
  assert.equal(absent.verdict, 'Not run')
  assert.equal(absent.theorem, undefined)
  const result = run(process.env)
  assert.equal(result.modelHash, createHash('sha256').update(readFileSync(file)).digest('hex'))
  assert.equal(result.assumptions.length, 2)
  if (['Fixture or Lean unavailable', 'Lean pin mismatch'].includes(result.reason)) {
    assert.equal(result.verdict, 'Not run')
    t.diagnostic('Pinned Lean unavailable; no proof claimed')
  } else {
    assert.equal(result.verdict, 'Proved')
    assert.equal(result.checker.version, '4.36.0')
    assert.equal(result.theorem, 'guarded')
  }
  appendFileSync(file, '\naxiom unsafeClaim : False\n')
  const altered = run(process.env)
  assert.equal(altered.reason, 'Fixture pin mismatch')
  assert.equal(altered.verdict, 'Not run')
  assert.equal(altered.theorem, undefined)
})
