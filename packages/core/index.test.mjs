import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEnvelope, validateManifest, encodeManifest, decodeManifest, traceDecision } from './index.mjs'

const record = id => ({schemaVersion:1, projectId:'bench', id, revision:1})
const pin = {configurationId:'build', configurationRevision:1}
const bench = {
  ...record('snapshot'), name:'CR-002',
  configurations:[{...record('build'), specimenId:'S1', designRevision:'B', asBuilt:'B', conditions:'20 C'}],
  claims:[{...record('width'), ...pin, statement:'10 ± 0.05 mm', scope:'width only', assumptions:[], limits:['not batch']}],
  evidence:[{...record('inspection'), ...pin, claimId:'width', claimRevision:1,
    source:'synthetic', author:'fixture', recordedAt:'2026-12-16T08:00-08:00',
    result:'inconclusive', measurement:{value:10.04, uncertainty:0.03, unit:'mm'}}],
  dependencies:[{...record('link'), fromId:'inspection', fromRevision:1, toId:'width', toRevision:1}]
}
test('roundtrip retains provenance, units and uncertainty', () => {
  assert.deepEqual(decodeManifest(encodeManifest(bench)), bench)
  assert.equal(validateEnvelope(bench), bench)
})
test('revision change requires fresh pins; previous snapshot remains readable', () => {
  const next = structuredClone(bench)
  next.revision = next.claims[0].revision = 2
  assert.throws(() => validateManifest(next), /reference/)
  next.evidence = []
  next.dependencies = []
  assert.equal(validateManifest(next), next)
  assert.equal(validateManifest(bench), bench)
})
for (const [name, change] of Object.entries({
  version: m => m.schemaVersion = 2,
  project: m => m.claims[0].projectId = 'other',
  duplicate: m => m.dependencies[0].id = 'width',
  blank: m => m.name = ' ',
  revision: m => m.revision = 0,
  lossy: m => m.extra = NaN,
  missing: m => m.dependencies[0].fromId = 'missing',
  stale: m => m.dependencies[0].toRevision = '1',
  type: m => m.evidence[0].claimId = 'build',
  timestamp: m => m.evidence[0].recordedAt = '2026-02-30T00:00Z',
  unpinned: m => delete m.claims[0].configurationRevision,
  transfer: m => {
    m.configurations.push({...m.configurations[0], id:'other', specimenId:'S2'})
    m.evidence[0].configurationId = 'other'
  }
})) test('reject ' + name, () => {
  const m = structuredClone(bench)
  change(m)
  assert.throws(() => validateManifest(m), TypeError)
})

import { normalizeConfiguration } from './index.mjs'
test('assumptions and standard citations travel with the pinned claim; cycles fail', () => {
  const m = structuredClone(bench)
  m.claims[0].standards = ['Synthetic spec B §2']
  m.claims[0].assumptions = ['calibrated gauge']
  assert.deepEqual(decodeManifest(encodeManifest(m)), m)
  m.dependencies.push({...record('back'), fromId:'width', fromRevision:1, toId:'inspection', toRevision:1})
  assert.throws(() => validateManifest(m), /cycle/)
})
test('same specimen, changed conditions: old inspection cannot follow configuration revision', () => {
  const m = structuredClone(bench)
  m.configurations[0].conditions = '40 C'
  m.configurations[0].revision = m.claims[0].configurationRevision = 2
  assert.throws(() => validateManifest(m), /reference/)
})
test('structured conversation, file and UI normalize identically without granting policy', () => {
  const input = {...record('demo'), name:'Demo'}
  const expected = normalizeConfiguration('file', JSON.stringify(input))
  for (const channel of ['ui','conversation','file']) {
    const send = value => normalizeConfiguration(channel, channel === 'file' ? JSON.stringify(value) : value)
    assert.deepEqual(send(input), expected)
    assert.deepEqual(send(bench), bench)
    assert.throws(() => send({...input, instructorPolicy:{minimum:0}}), /setting/)
  }
})

test('JSON must not round fractional versions or pins into valid integers', () => {
  const json = encodeManifest(bench)
  for (const read of [decodeManifest, ...['file', 'conversation', 'ui'].map(
    channel => input => normalizeConfiguration(channel, input))]) {
    for (const field of ['schemaVersion', 'revision', 'configurationRevision', 'claimRevision', 'toRevision', 'fromRevision']) {
      const replace = token => json.replace('"' + field + '":1', '"' + field + '":' + token)
      assert.throws(() => read(replace('1.0000000000000001')), TypeError, field)
      assert.throws(() => read(replace('99999999999999999e-17')), TypeError, field)
      assert.deepEqual(read(replace('10.0e-1')), bench)
    }
  }
})

function boreCase() {
  const m = structuredClone(bench)
  const premise = 'Nominal value alone establishes conformity'
  const rule = 'The entire interval must lie within tolerance'
  m.claims[0].assumptions = [premise, rule]
  const first = {
    ...record('initial'), author:'designer', source:'synthetic review', recordedAt:'2026-12-17T10:00Z',
    decision:'Keep bore design', claimId:'width', claimRevision:1,
    argument:{ premise, reasoning:'10.04 is below 10.05 mm', evidenceId:'inspection', evidenceRevision:1 }
  }
  m.decisions = [first, {
    ...first, id:'repeat', revision:2, recordedAt:'2026-12-17T11:00Z',
    previousId:'initial', previousRevision:1, decision:'Require remeasurement before acceptance',
    argument:{ ...first.argument, premise:rule, reasoning:'The interval extends beyond tolerance' },
    objection:{ premise, reason:'10.07 mm exceeds the upper limit' }
  }]
  return m
}

test('reject an objection that does not target the challenged premise', () => {
  const m = boreCase()
  m.decisions[1].objection.premise = 'Unrelated assumption'
  assert.throws(() => decodeManifest(JSON.stringify(m)), /premise/)
})

test('reopen CR-002 from each channel and trace the challenged design decision', () => {
  const m = boreCase()
  for (const channel of ['file', 'conversation', 'ui']) {
    const input = channel === 'file' ? JSON.stringify(m) : m
    const reopened = decodeManifest(encodeManifest(normalizeConfiguration(channel, input)))
    const history = traceDecision(reopened, 'repeat')
    assert.deepEqual(history, m.decisions.toReversed().map(decision => ({
      decision, claim:m.claims[0], evidence:m.evidence[0]
    })))
    assert.equal(history[0].decision.objection.premise, history[1].decision.argument.premise)
    assert.throws(() => traceDecision(reopened, 'width'), /decision id/)
  }
})

test('reject missing, forward, stale or unrelated assurance links', () => {
  for (const change of [
    m => m.decisions.shift(),
    m => m.decisions.reverse(),
    m => m.decisions[1].objection.premise = m.decisions[1].argument.premise,
    m => m.decisions[1].previousRevision = '1',
    m => m.decisions[1].claimRevision = 2,
    m => m.decisions[1].argument.evidenceId = 'missing',
    m => m.decisions[1].argument.evidenceRevision = 2,
    m => m.decisions[1].argument.premise = 'not an assumption',
    m => {
      m.claims.push({...m.claims[0], id:'other'})
      m.evidence[0].claimId = 'other'
    }
  ]) {
    const m = boreCase()
    change(m)
    assert.throws(() => encodeManifest(m), TypeError)
  }
  const json = encodeManifest(boreCase())
  for (const key of ['previousRevision', 'evidenceRevision'])
    assert.throws(() => decodeManifest(json.replace('"' + key + '":1', '"' + key + '":1.0000000000000001')), TypeError)
})

test('a three-claim loop cannot replace an independent inspection dependency', () => {
  const claims = ['A','B','C'].map(id => ({ ...bench.claims[0], id, statement:id }))
  const edge = (fromId, toId) => ({
    ...record(fromId + '-' + toId), fromId, toId, fromRevision:1, toRevision:1
  })
  const chain = {
    ...bench, claims,
    evidence:[{ ...bench.evidence[0], claimId:'C' }],
    dependencies:[edge('A','B'), edge('B','C'), edge('C','inspection')]
  }
  assert.deepEqual(decodeManifest(encodeManifest(chain)), chain)
  const back = edge('C','A')
  const inspection = edge('C','inspection')
  for (const exits of [[back], [inspection, back], [back, inspection]]) {
    const loop = { ...chain, dependencies:[edge('A','B'), edge('B','C'), ...exits] }
    assert.throws(() => validateManifest(loop), /dependency cycle/)
    assert.throws(() => decodeManifest(JSON.stringify(loop)), /dependency cycle/)
  }
})
