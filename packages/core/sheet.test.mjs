import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateSheet } from './sheet.mjs'

const formula = (name,left,op,right) => ({ kind:'formula', name,left,op,right,source:'Statics §1' })
const input = (name,value,unit) => ({ kind:'input', name,value,unit })
const sheet = { schemaVersion:1, projectId:'bench', id:'arm', revision:1, rows:[
  formula('total','moment','+','moment'), formula('moment','force','*','arm'),
  input('force',12,'N'), input('arm',2,'m')
] }

test('revision recomputes downstream values and preserves formula provenance', () => {
  const next = structuredClone(sheet)
  next.revision++
  next.rows[3].value = 3
  next.rows[1].value = 24
  const first = calculateSheet(sheet)
  const second = calculateSheet(next)
  assert.deepEqual([first.revision, first.results[1].value, first.results[0].value], [1,24,48])
  assert.deepEqual([second.revision, second.results[1].value, second.results[0].value], [2,36,72])
  assert.equal(second.results[1].unit,'N·m')
  assert.deepEqual(second.results[1].formula,{ left:'force',op:'*',right:'arm',source:'Statics §1' })
})

test('reject the entire graph on cycles, incompatible sums and incomplete definitions', () => {
  for (const [change, reason] of [[{left:'total'},/cycle/],[{op:'+'},/dimensions/],
    [{source:''},/provenance/],[{right:'missing'},/Missing/],[{name:'arm'},/name/]]) {
    const bad = structuredClone(sheet)
    Object.assign(bad.rows[1], change)
    assert.throws(() => calculateSheet(bad), reason)
  }
  assert.throws(() => calculateSheet({...sheet, revision:0}))
})

test('derived units cancel; zero division and unknown units fail', () => {
  const run = (value,unit) => calculateSheet({...sheet,rows:[
    formula('current','supply','/','resistance'),input('supply',12,'V'),input('resistance',value,unit)
  ]}).results[0]
  assert.equal(run(4,'ohm').unit,'A')
  assert.equal(run(4,'ohm').value,3)
  assert.throws(() => run(0,'ohm'),/Nonfinite/)
  assert.throws(() => run(4,'kΩ'),/unit/)
})
