import test from 'node:test'
import assert from 'node:assert/strict'
import * as core from './index.mjs'

const record = id => ({schemaVersion:1, projectId:'bench', id, revision:1})
const pin = configurationId => ({configurationId, configurationRevision:1})
const part = id => ({...record(id), specimenId:id, designRevision:'B', asBuilt:'B', conditions:'20 C'})

function fixture() {
  const m = {...record('snapshot'), name:'Bench', configurations:[part('spare')],
    claims:[], evidence:[], dependencies:[]}
  for (const id of ['A','B']) {
    const members = [pin(id + '-shaft'), pin(id + '-bore')]
    m.configurations.push({...part(id), members}, part(id + '-shaft'), part(id + '-bore'))
    const claim = {...record(id + '-fit'), ...pin(id), statement:'Fits', scope:id, assumptions:[], limits:[]}
    m.claims.push(claim)
    m.evidence.push({...record(id + '-test'), ...pin(id), members:structuredClone(members),
      claimId:claim.id, claimRevision:1, source:'synthetic', author:'fixture',
      recordedAt:'2026-12-16T10:00Z', result:'accepted'})
  }
  return m
}

test('assembly pins must resolve to distinct installed parts', () => {
  for (const id of ['missing','A','A-fit','A-bore','B']) {
    const m = fixture()
    m.configurations[1].members[0] = pin(id)
    m.evidence[0].members[0] = pin(id)
    assert.throws(() => core.encodeManifest(m), TypeError, id)
  }
})

test('replace a shaft without transferring inspection or changing assembly B', () => {
  const m = fixture()
  const before = core.encodeManifest(m)
  const {manifest, staleClaims} = core.replaceMember(m, 'A', 'A-shaft', pin('spare'), 2, 2)
  const next = core.decodeManifest(core.encodeManifest(manifest))
  assert.equal(core.encodeManifest(m), before)
  assert.deepEqual(staleClaims, [m.claims[0]])
  assert.deepEqual(next.claims, [m.claims[1]])
  assert.deepEqual(next.evidence, [m.evidence[1]])
  assert.deepEqual(next.configurations.slice(4), m.configurations.slice(4))
  assert.deepEqual(next.configurations[1].members, [pin('spare'), pin('A-bore')])
  next.claims.push({...m.claims[0], configurationRevision:2})
  next.evidence.push({...m.evidence[0], configurationRevision:2})
  assert.throws(() => core.encodeManifest(next), /membership/)
})

test('reject stale or rounded member revisions, missing evidence scope and reused assembly pins', () => {
  const m = fixture()
  for (const configurationRevision of ['1', 2])
    assert.throws(() => core.replaceMember(m, 'A', 'A-shaft', {...pin('spare'), configurationRevision}, 2, 2), /reference/)
  assert.throws(() => core.replaceMember(m, 'A', 'A-shaft', pin('spare'), 1, 2), /revisions/)
  const json = core.encodeManifest(m).replace('"configurationRevision":1', '"configurationRevision":1.0000000000000001')
  assert.throws(() => core.decodeManifest(json), /configurationRevision/)
  delete m.evidence[0].members
  assert.throws(() => core.encodeManifest(m), /membership/)
})

test('invalidate downstream claims but not independent component checks', () => {
  const m = fixture()
  m.claims.push({...m.claims[0], id:'system', ...pin('A-bore')},
    {...m.claims[0], id:'diameter', ...pin('A-bore')})
  m.dependencies.push({...record('requires'), fromId:'system', fromRevision:1, toId:'A-test', toRevision:1})
  assert.throws(() => core.replaceMember(m, 'A', 'A-shaft', pin('B-shaft'), 2, 2), /member/)
  const {manifest, staleClaims} = core.replaceMember(m, 'A', 'A-shaft', pin('spare'), 2, 2)
  assert.deepEqual(staleClaims.map(row => row.id), ['A-fit','system'])
  assert.deepEqual(manifest.claims.map(row => row.id), ['B-fit','diameter'])
  assert.deepEqual(manifest.dependencies, [])
})
