import test from 'node:test'
import assert from 'node:assert/strict'
import { repeatability } from './repeatability.mjs'

const plan = ['a', 'b', 'c'].map(runId => ({ runId, caseId: 'span', modelRevision: 'demo-v1',
  inputPin: 'a'.repeat(64), settingsPin: 'b'.repeat(64) }))
const results = plan.map((row, i) => ({ ...row, verdict: i === 1 ? 'fail' : 'pass' }))

test('pass, fail, pass gives two verdicts in three runs, independent of delivery order', () => {
  const [group] = repeatability(plan, results.toReversed())
  assert.deepEqual(group.runs.map(row => row.verdict), ['pass', 'fail', 'pass'])
  assert.deepEqual(group.counts, { pass: 2, fail: 1, abstain: 0 })
  assert.deepEqual([group.distinct, group.observed, group.status], [2, 3, 'varied'])
})

test('changed pins split planned cohorts; missing results are not agreement', () => {
  for (const change of [{ settingsPin: 'c'.repeat(64) }, { modelRevision: 'demo-v2' },
    { inputPin: 'd'.repeat(64) }, { caseId: 'load' }]) {
    const changed = [plan[0], { ...plan[1], ...change }, plan[2]]
    const [same, other] = repeatability(changed, [results[0], results[2]])
    assert.equal(same.status, 'unanimous')
    assert.deepEqual([other.status, other.missing, other.observed], ['incomplete', ['b'], 0])
    assert.throws(() => repeatability(changed, results), TypeError)
  }
  const [partial] = repeatability(plan, [results[0], results[2]])
  assert.deepEqual([partial.status, partial.planned, partial.missing], ['incomplete', 3, ['b']])
})

test('one abstention is not repeatability; reject duplicate or unplanned runs', () => {
  const abstain = { ...results[0], verdict: 'abstain' }
  const [one] = repeatability([plan[0]], [abstain])
  assert.equal(one.status, 'insufficient')
  assert.equal(one.counts.abstain, 1)
  assert.throws(() => repeatability(plan, [abstain, results[0]]), TypeError)
  assert.throws(() => repeatability([...plan, plan[0]], []), TypeError)
  assert.throws(() => repeatability(plan, [{ ...abstain, runId: 'unknown' }]), TypeError)
  assert.throws(() => repeatability(plan, [{ ...abstain, verdict: 'timeout' }]), TypeError)
})
