import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { checkState } from './smt.mjs'

test('packaged single-state SMT controls', t => {
  const root = mkdtempSync(join(tmpdir(), 'ib-smt-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'workbench')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), dir])
  const file = join(dir, 'dist/smt.mjs')
  const run = model => JSON.parse(execFileSync(process.execPath, [file, model], { encoding: 'utf8' }))
  const good = run('guarded'), bad = run('faulty')
  assert.notEqual(good.modelHash, bad.modelHash)
  assert.notDeepEqual(good.assumptions, bad.assumptions)
  assert.throws(() => checkState('(check-sat)'), /Expected/)
  const source = readFileSync(file, 'utf8')
  const substitute = path => writeFileSync(file, source.replace(/^const executable = .*$/m,
    'const executable = ' + JSON.stringify(path)))
  substitute(join(root, 'absent'))
  assert.equal(run('guarded').reason, 'Solver unavailable')
  substitute(process.execPath)
  const mismatch = run('faulty')
  assert.equal(mismatch.verdict, 'Not run')
  assert.equal(mismatch.reason, 'Solver pin mismatch')
  assert.equal(mismatch.solver, undefined)
  if (['Solver unavailable', 'Solver pin mismatch'].includes(good.reason)) {
    assert.equal(bad.verdict, 'Not run')
    return t.diagnostic('Pinned binary unavailable; no solver verdict checked')
  }
  assert.equal(good.verdict, 'unsat')
  assert.equal(bad.verdict, 'sat')
  for (const row of [good, bad]) assert.equal(row.solver.version, '4.15.3')
})
