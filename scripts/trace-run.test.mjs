import test from 'node:test'
import assert from 'node:assert/strict'
import { trace } from './trace-run.mjs'
import mapping from './trace-plan.json' with { type: 'json' }

const revision = 'a'.repeat(40)
const rows = mapping.flatMap(({ file, tests }) =>
  tests.map(name => ({ file, name, nesting: 0, status: 'passed' })))
const report = observations => trace(revision, 'fixture', observations)

test('one missing observation uncovers the requirement despite its other pass', () => {
  assert.deepEqual(report(rows).uncovered, [])
  const partial = report(rows.slice(0, -1))
  assert.deepEqual(partial.uncovered, ['#471'])
  assert.equal(partial.cases.at(-1).lastRunSHA, null)
  assert.equal(partial.cases.at(-2).lastRunSHA, revision)
  assert.equal(partial.cases.at(-1).reason, 'missing result')
})

test('no credit for skipped, failing, duplicate or unexpected cases', () => {
  for (const status of ['skipped', 'failing'])
    assert.deepEqual(report(rows.with(0, { ...rows[0], status })).uncovered, ['#447'])
  assert.throws(() => report([...rows, rows[0]]), /duplicate/)
  assert.throws(() => report([{ ...rows[0], name: 'unknown' }]), /Unmapped/)
})
