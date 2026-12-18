import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadExercise, parseExercise } from './sdk.mjs'

const header = { schemaVersion: 1, projectId: 'wind', revision: 1, id: 'lift' }
const exercise = { header, packs: [{ ...header, id: 'balance', term: 'Lift',
  milestone: 'After tare', criterion: 'Net lift must exceed 3 N',
  evidence: 'Record gross and tare forces', specialist: 'Aero', why: 'Avoid counting preload' }],
  units: ['N'], inputs: [{ name: 'gross', value: 5, unit: 'N' }, { name: 'tare', value: 2, unit: 'N' }] }

test('author outside repository; load unchanged and diagnose undeclared unit', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'ib-exercise-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const file = join(cwd, 'lift.json')
  const run = () => spawnSync(process.execPath, [join(import.meta.dirname, 'sdk.mjs'), 'lift.json'],
    { cwd, encoding: 'utf8', timeout: 5000 })
  const json = JSON.stringify(exercise, null, 2)
  writeFileSync(file, json)
  assert.deepEqual(loadExercise(file), exercise)
  assert.equal(run().status, 0)
  assert.equal(readFileSync(file, 'utf8'), json)
  const bad = structuredClone(exercise)
  bad.inputs[1].unit = 'kg'
  writeFileSync(file, JSON.stringify(bad))
  const result = run()
  assert.equal(result.status, 1)
  assert.equal(result.stderr.trim(), '$.inputs[1].unit: undeclared unit')
})

test('reject hooks, mixed projects and duplicate measurements', () => {
  for (const change of [{ hook: 'run' }, { header: { ...header, projectId: 'other' } },
    { inputs: [...exercise.inputs, exercise.inputs[0]] }])
    assert.throws(() => parseExercise(JSON.stringify({ ...exercise, ...change })), TypeError)
})
