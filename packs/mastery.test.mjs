import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createExercise } from './rubric.mjs'
import { benchHint } from './hint.mjs'
import { transferRecord } from './mastery.mjs'

const skill = 'measurement-uncertainty'
const teacher = {}
const bench = createExercise('bench', teacher)
bench.publish(teacher, [skill])
function observation(family, attemptId, changes = {}) {
  return { attempt: bench.start('demo', attemptId), family, skill, evidenceId: 'result-' + attemptId,
    unseen: true, assisted: false, status: 'passed', ...changes }
}
const record = (...rows) => transferRecord('demo', skill, rows)

test('repeat A and hinted B do not qualify; fresh C supplies the second link', () => {
  const a = observation('A', 'a1')
  const repeat = observation('A', 'a2')
  const b = observation('B', 'b1')
  b.assisted = Boolean(benchHint(b.attempt, { reading: 10 }))
  const partial = record(a, repeat, b)
  assert.equal(partial.mastered, false)
  assert.deepEqual(partial.excluded.map(row => row.reasons), [['previously seen'], ['assisted']])
  const complete = record(a, repeat, b, observation('C', 'c1'))
  assert.equal(complete.mastered, true)
  assert.deepEqual(complete.credited.map(row => [row.family, row.evidenceId, row.rubricRevision]),
    [['A', 'result-a1', 1], ['C', 'result-c1', 1]])
  const guide = readFileSync(new URL('./mastery.md', import.meta.url), 'utf8')
  const [, input] = guide.match(/node --input-type=module <<'NODE'\n([\s\S]+?)\nNODE\n/)
  const output = execFileSync(process.execPath, ['--input-type=module'], {
    cwd: new URL('../', import.meta.url), input, encoding: 'utf8'
  })
  assert.deepEqual(output.trim().split(/\r?\n/), [
    'Before C: locked result-a1',
    'Guided C: locked result-a1',
    'Independent C: met result-a1, result-c1'
  ])
})

test('an unsuccessful or assisted first exposure cannot be reset by retrying', () => {
  for (const first of [{ status: 'failed' }, { assisted: true }, { unseen: false }]) {
    const result = record(observation('A', 'a1'), observation('B', 'b1', first), observation('B', 'b2'))
    assert.equal(result.mastered, false)
    assert.equal(result.credited.length, 1)
  }
})

test('reject duplicate evidence, mixed scope and missing assistance status', () => {
  const a = observation('A', 'a1')
  for (const change of [{ evidenceId: a.evidenceId }, { attempt: a.attempt }, { assisted: undefined },
    { skill: 'other' }, { attempt: bench.start('other', 'other1') }]) {
    assert.throws(() => record(a, observation('C', 'c1', change)), TypeError)
  }
})
