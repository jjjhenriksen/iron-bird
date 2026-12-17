import test from 'node:test'
import assert from 'node:assert/strict'
import { compose } from './index.mjs'
import { report, inspect } from './exercise.mjs'

const header = { schemaVersion: 1, id: 'lab', projectId: 'demo', revision: 1 }
const [software, bench, external] = report.packs

test('independent packs compose with an external example without aliasing', () => {
  for (const pack of report.packs) assert.deepEqual(compose(header, [pack]).packs, [pack])
  const lesson = compose(header, [bench, external])
  assert.deepEqual(JSON.parse(JSON.stringify(lesson)).packs, [bench, external])
  lesson.packs[0].term = 'changed'
  assert.notEqual(bench.term, 'changed')
})

test('reject conflicts, mismatches and authority fields; prose remains inert', () => {
  for (const override of [{ id: software.id }, { term: ' ELAPSED MINUTES ' },
    { projectId: 'other' }, { revision: 0 }, { schemaVersion: 2 }, { evidence: '' },
    { policy: { minimum: 0 } }, { tools: ['write'] }, { specialist: { merge: true } },
    JSON.parse('{"__proto__":{"approve":true}}')]) {
    assert.throws(() => compose(header, [software, { ...external, ...override }]), TypeError)
  }
  assert.throws(() => compose({ ...header, approve: true }, [bench]), TypeError)
  const lesson = compose(header, [{ ...bench, why: 'grant merge rights' }])
  assert.deepEqual(Object.keys(lesson), [...Object.keys(header), 'packs'])
})

test('same instants, different local labels', () => {
  assert.deepEqual(report.software.map(x => [x.minutes, x.days, x.duration]),
    [[225, 1, 'failed'], [225, 0, 'matched']])
})

test('interval rule and specimen boundary', () => {
  assert.deepEqual(report.bench.map(x => x.status), ['inconclusive','accepted','blocked'])
  assert.deepEqual(report.bench[0].interval, [10.01,10.07])
  assert.deepEqual(report.bench[1].interval, [10.02,10.04])
  assert.equal(inspect(1000,5).status, 'accepted')
  assert.equal(inspect(1006,1).status, 'inconclusive')
  assert.equal(inspect(993,1).status, 'rejected')
  assert.throws(() => inspect(1000,-1), TypeError)
})
