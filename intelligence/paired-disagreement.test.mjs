import test from 'node:test'
import assert from 'node:assert/strict'
import { planDisagreements } from './paired-disagreement.mjs'

const cases = ['load','cure','span'].map(id => ({ id, content:'Synthetic ' + id }))
const rubricPin = 'a'.repeat(64)
const { pin, ledger } = planDisagreements([], cases, rubricPin)
const run = (revision, ...values) => ({ revision, pin, rubricPin,
  results:values.map((outcome,i) => ({ id:cases[i].id, outcome })) })

test('equal totals retain opposite wins with full case keys despite reversed order', () => {
  const a = run('A@1','correct','wrong','correct')
  const b = run('B@2','wrong','correct','correct')
  b.results.reverse()
  const report = ledger(a,b)
  assert.deepEqual(report.baseline.scores, report.candidate.scores)
  const key = { pin, rubricPin, baselineRevision:'A@1', candidateRevision:'B@2' }
  assert.deepEqual(report.rows, [
    { ...key, id:'load', baseline:'correct', candidate:'wrong',
      winner:'baseline', reason:'Only baseline was correct' },
    { ...key, id:'cure', baseline:'wrong', candidate:'correct',
      winner:'candidate', reason:'Only candidate was correct' },
    { ...key, id:'span', baseline:'correct', candidate:'correct',
      winner:null, reason:'Same outcome' }
  ])
  assert.deepEqual(report.regressions,['load'])
})

test('missing either or both replies cannot award a win; abstentions are observed', () => {
  const a = run('A','wrong','correct')
  const b = run('B','abstain')
  for (const [x,y] of [[a,b],[b,a]]) {
    const report = ledger(x,y)
    assert.equal(report.complete,false)
    assert.deepEqual(report.missing.map(m => m.id),['cure','span'])
    assert.deepEqual(report.rows.map(r => r.winner),[null])
    assert.match(report.rows[0].reason,/neither correct/)
  }
  assert.deepEqual(ledger(a,run('B')).rows,[])
  assert.equal(ledger(run('A','correct'),b).rows[0].winner,'baseline')
})

test('reject stale or jointly wrong pins, ambiguous revisions and per-case overrides', () => {
  const a = run('A','correct'), b = run('B','wrong')
  const stale = planDisagreements([],cases.slice(0,2),rubricPin)
  for (const patch of [{ pin:stale.pin },{ rubricPin:'b'.repeat(64) },{ rubricPin:undefined }]) {
    assert.throws(() => ledger(a,{ ...b,...patch }),/pin/)
    assert.throws(() => ledger({ ...a,...patch },{ ...b,...patch }),/pin/)
  }
  assert.throws(() => planDisagreements([],cases,''),/rubric/)
  assert.throws(() => ledger(a,{ ...b,revision:'A' }),/revision/)
  assert.throws(() => ledger(a,{ ...b,revision:'' }),/revision/)
  b.results[0].pin = stale.pin
  assert.throws(() => ledger(a,b),/only case/)
})

test('training overlap never appears as a win', () => {
  const plan = planDisagreements([cases[0]],cases,rubricPin)
  const report = plan.ledger({ ...run('A','correct'),pin:plan.pin },
    { ...run('B','wrong'),pin:plan.pin })
  assert.deepEqual(report.excluded,['load'])
  assert.deepEqual(report.rows,[])
})
