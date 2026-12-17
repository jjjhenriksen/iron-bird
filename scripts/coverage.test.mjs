import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { coverage } from './coverage.mjs'

const context = { revision: 'a'.repeat(40), environment: 'node24-offline' }
const local = { requirement: 'S5', level: 'local', mode: 'simulated' }
const plan = ['a', 'b', 'c', 'd'].map(id => ({ ...local, id }))
const results = plan.map((row, i) => ({
  ...context, ...row, status: ['passed', 'failing', 'skipped', 'blocked'][i]
}))
const batch = { ...context, plan, results }

test('counts failures as executed but not skipped or blocked cases', () => {
  const report = coverage(batch)
  assert.deepEqual(report.groups, [
    { ...local, executed: 2, passed: 1, failing: 1, skipped: 1, blocked: 1 }
  ])
  assert.equal(report.revision, context.revision)
  assert.equal(report.environment, context.environment)
  assert.equal(coverage({ ...batch, results: results.slice(1) }).groups[0].blocked, 2)
})

test('separates requirements, profiles and replay; no live credit even if asserted', () => {
  const plan = [local, { ...local, requirement: 'O6' }, { ...local, level: 'integration' },
    { ...local, mode: 'replay' }, { ...local, level: 'live' },
    { ...local, level: 'live', mode: 'live' }].map((row, i) => ({ ...row, id: String(i) }))
  const results = plan.map(row => ({ ...context, ...row, status: 'passed' }))
  const report = coverage({ ...context, plan, results })
  assert.deepEqual(report.groups.map(g => g.executed), [1, 1, 1, 1, 0, 0])
  assert.deepEqual(report.groups.map(g => g.blocked), [0, 0, 0, 0, 1, 1])
})

test('blocks stale or incomplete observations and rejects ambiguous batches', () => {
  for (const change of [{ revision: 'b'.repeat(40) }, { environment: undefined },
    { requirement: 'O6' }, { level: 'integration' }, { mode: 'replay' }, { status: 'unknown' }]) {
    const report = coverage({ ...batch, results: [{ ...results[0], ...change }] })
    assert.equal(report.groups[0].blocked, 4)
  }
  assert.throws(() => coverage({ ...batch, plan: [...plan, plan[0]] }), /Invalid/)
  assert.throws(() => coverage({ ...batch, results: [...results, results[0]] }), /duplicate/)
  assert.throws(() => coverage({ ...batch, results: [{ id: 'extra' }] }), /Unknown/)
})

test('CLI reports gaps without echoing raw diagnostics', () => {
  const run = input => spawnSync(process.execPath, ['scripts/coverage.mjs'], {
    input: JSON.stringify(input), encoding: 'utf8'
  })
  const one = { ...context, plan: [plan[0]] }
  assert.equal(run({ ...one, results: [results[0]] }).status, 0)
  const missing = run(one)
  assert.equal(missing.status, 1)
  assert.equal(JSON.parse(missing.stdout).cases[0].status, 'blocked')
  const invalid = run({ ...one, revision: 'private-diagnostic' })
  assert.equal(invalid.status, 2)
  assert.doesNotMatch(invalid.stderr, /private-diagnostic/)
})
