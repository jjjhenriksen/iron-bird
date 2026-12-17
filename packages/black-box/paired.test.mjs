import test from 'node:test'
import assert from 'node:assert/strict'
import { freezeCases } from './paired.mjs'

const cases = ['a','b','c'].map(id => ({ id, content:'fixture '+id }))
const { pin, compare } = freezeCases([], cases)
const run = (revision, ...values) => ({ pin, revision,
  results:values.map((outcome,i) => ({ id:cases[i].id, outcome })) })

test('higher paired accuracy still exposes a lost case despite result reordering', () => {
  const candidate = run('v2','wrong','correct','correct')
  candidate.results.reverse()
  const r = compare(run('v1','correct','wrong','wrong'), candidate)
  assert.equal(r.complete,true)
  assert.equal(r.baseline.scores.attemptedAccuracy,1/3)
  assert.equal(r.candidate.scores.attemptedAccuracy,2/3)
  assert.deepEqual(r.regressions,['a'])
  assert.deepEqual([r.baseline.revision,r.candidate.revision],['v1','v2'])
  assert.equal('promote' in r,false)
})

test('exclude training IDs and renamed text, preserve frozen assignment', () => {
  const rows = structuredClone(cases)
  const frozen = freezeCases([{ id:'a',content:'old' },{ content:' fixture   b ' }],rows)
  rows.pop()
  assert.notEqual(frozen.pin,pin)
  const both = { ...run('v1','wrong','wrong','correct'), pin:frozen.pin }
  const r = frozen.compare(both,{ ...both, revision:'v2' })
  assert.deepEqual(r.excluded,['a','b'])
  assert.equal(r.candidate.scores.total,1)
  assert.equal(r.assigned,3)
  assert.throws(() => frozen.compare(both,run('v2')), /pinned/)
})

test('missing either or both is incomplete; abstention is an observed outcome', () => {
  const a = run('v1','correct','wrong'), b = run('v2','abstain')
  for (const [x,y] of [[a,b],[b,a]]) {
    const r = compare(x,y)
    assert.equal(r.complete,false)
    assert.equal(r.paired,1)
    assert.deepEqual(r.missing,[
      { id:'b',baselineMissing:x===b,candidateMissing:y===b },
      { id:'c',baselineMissing:true,candidateMissing:true }
    ])
  }
  assert.equal(compare(a,b).candidate.scores.attemptedAccuracy,null)
  assert.deepEqual(compare(a,b).regressions,['a'])
  assert.equal(compare(a,run('v2')).baseline.scores,null)
})

test('reject duplicate or foreign observations, malformed outcomes and revisions', () => {
  const a = run('v1','correct')
  for (const bad of [{ ...a,revision:' ' },run('v2','timeout'),
    { ...a,results:[...a.results,...a.results] },{ ...a,results:[{ id:'x',outcome:'wrong' }] }])
    assert.throws(() => compare(a,bad))
  assert.throws(() => freezeCases([], [...cases,cases[0]]))
})
