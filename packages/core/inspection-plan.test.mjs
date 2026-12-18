import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectionPlan } from './inspection-plan.mjs'

const pin = id => ({ schemaVersion: 1, projectId: 'synthetic', id, revision: 2 })
const design = pin('housing')
const critical = ['bore', 'length'].map(id => ({ ...pin(id), method: 'direct measurement' }))
const entries = critical.map(({ id, method }, i) => ({
  design, requirement: pin(id), method, instrument: i ? 'caliper' : 'bore gauge',
  samplingRule: i ? 'first part per lot' : 'every part'
}))
const plan = rows => inspectionPlan(design, critical, rows)

test('map critical dimensions in requirement order, never infer verification', () => {
  const result = plan(entries.toReversed())
  assert.deepEqual(result.uncovered, [])
  assert.deepEqual(result.rows, critical.map(({ id, revision, method }, i) => ({
    id, revision, method, status: 'planned', instrument: entries[i].instrument,
    samplingRule: entries[i].samplingRule
  })))
  assert.deepEqual(plan(entries.slice(1)).uncovered, ['bore'])
  assert.deepEqual(plan([]).uncovered, ['bore', 'length'])
})

test('stale or incomplete assignments expose gaps without transferring instructions', () => {
  const [row] = plan(entries.with(0, { ...entries[0], design: { ...design, revision: 1 },
    requirement: { ...pin('bore'), revision: '2' }, method: 'visual',
    instrument: ' ', samplingRule: null })).rows
  assert.equal(row.status, 'uncovered')
  assert.deepEqual(row.gaps, ['design revision', 'characteristic revision', 'method',
    'instrument', 'sampling rule'])
  assert.ok(!('instrument' in row))
})

test('reject duplicate, foreign or unscoped assignments and empty critical sets', () => {
  for (const rows of [[...entries, entries[0]], [{ ...entries[0], requirement: pin('other') }],
    [{ ...entries[0], design: { ...design, projectId: 'foreign' } }], undefined])
    assert.throws(() => plan(rows), TypeError)
  assert.throws(() => inspectionPlan(design, [], []), TypeError)
})

test('each individual gap prevents planning even when all other fields match', () => {
  for (const [change, gap] of [
    [{ design: { ...design, revision: 1 } }, 'design revision'],
    [{ requirement: { ...pin('bore'), revision: 1 } }, 'characteristic revision'],
    [{ method: 'visual' }, 'method'], [{ instrument: '' }, 'instrument'],
    [{ samplingRule: undefined }, 'sampling rule']
  ]) {
    const result = plan(entries.with(0, { ...entries[0], ...change }))
    assert.deepEqual(result.uncovered, ['bore'])
    assert.deepEqual(result.rows[0].gaps, [gap])
  }
})
