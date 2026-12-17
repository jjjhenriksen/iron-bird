import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEnvelope, validateManifest, encodeManifest, decodeManifest } from './index.mjs'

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
