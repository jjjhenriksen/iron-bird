import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { flight, bench } from '../integration/scenarios.mjs'
import { replaceMember, encodeManifest, decodeManifest } from '../packages/core/index.mjs'
import { tenantRegistry } from '../administration/tenants.mjs'

// Inspect the reopened archive, not a transcript of the expected answer.
function replay(scenario) {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'ib-kestrel-'))
  const { history } = scenario(join(dir.path, 'dispute.sqlite'))
  const [seed, finding] = history.traces
  assert.equal(seed.finding.payload.injected, true)
  assert.equal(seed.events[1].type, 'challenge')
  assert.equal(seed.disposition.payload.outcome, 'overturned')
  assert.equal(finding.disposition.payload.outcome, 'upheld')
  assert.equal(history.metrics.length, 1)
  return { seed, finding }
}

const evidence = trace => trace.events.filter(e => e.type === 'evidence').map(e => e.payload.record)

export function overnight() {
  const { seed, finding } = replay(flight)
  const records = evidence(finding)
  const after = records.at(-1)
  assert.match(seed.rationale, /23:30-07:00.*06:15-04:00/)
  return {
    injectedObjection: seed.disposition.payload.outcome,
    dissent: seed.events.some(e => e.type === 'dissent'),
    originalMinutes: records[0].cases.map(c => c.actual.minutes),
    checks: records.map(r => r.status),
    revision: after.revision, corrected: after.cases.map(c => c.actual)
  }
}

export function inspection() {
  const { seed } = replay(bench)
  const records = evidence(seed)
  const [first, repeat] = records
  assert.notEqual(first.observation.id, repeat.observation.id)
  assert.match(records.at(-2).reason, /mismatch.*S2.*C/)
  assert.match(records.at(-1).reason, /No observation.*S2.*C/)
  return { checks: records.map(r => r.status), initialMm: first.interval, repeatMm: repeat.interval }
}

export function revision() {
  const row = id => ({ schemaVersion: 1, projectId: 'rig', revision: 1, id })
  const pin = configurationId => ({ configurationId, configurationRevision: 1 })
  const part = id => ({ ...row(id), specimenId: id, designRevision: 'B', asBuilt: 'B', conditions: '20 C' })
  const snapshot = { ...row('snapshot'), name: 'Drive rig', configurations: [part('spare')],
    claims: [], evidence: [], dependencies: [] }
  for (const id of ['A', 'B']) {
    const members = [pin(id + '-shaft'), pin(id + '-bore')]
    snapshot.configurations.push({ ...part(id), members }, part(id + '-shaft'), part(id + '-bore'))
    snapshot.claims.push({ ...row(id + '-fit'), ...pin(id), statement: 'Fits', scope: id,
      assumptions: [], limits: [] })
    snapshot.evidence.push({ ...row(id + '-test'), ...pin(id), members: structuredClone(members),
      claimId: id + '-fit', claimRevision: 1, source: 'synthetic', author: 'fixture',
      recordedAt: '2026-12-16T10:00Z', result: 'accepted' })
  }
  snapshot.claims.push({ ...snapshot.claims[0], id: 'drive', statement: 'Drive runs', ...pin('A-bore') })
  snapshot.dependencies.push({ ...row('requires'), fromId: 'drive', fromRevision: 1,
    toId: 'A-test', toRevision: 1 })
  const prior = encodeManifest(snapshot)
  const change = shaft => replaceMember(snapshot, 'A', 'A-shaft', pin(shaft), 2, 2)
  assert.throws(() => change('B-shaft'), /member/)
  const { manifest, staleClaims } = change('spare')
  const next = decodeManifest(encodeManifest(manifest))
  assert.equal(encodeManifest(snapshot), prior)
  assert.deepEqual(next.evidence, [snapshot.evidence[1]])
  assert.deepEqual(next.claims, [snapshot.claims[1]])
  assert.deepEqual(next.configurations.find(x => x.id === 'A').members, [pin('spare'), pin('A-bore')])
  const copied = structuredClone(next)
  copied.claims.push({ ...snapshot.claims[0], configurationRevision: 2 })
  copied.evidence.push({ ...snapshot.evidence[0], configurationRevision: 2 })
  assert.throws(() => encodeManifest(copied), /membership/)
  return { revision: next.revision, stale: staleClaims.map(c => c.id), retained: next.evidence.map(e => e.id) }
}

export function classrooms() {
  const { provision, evidence } = tenantRegistry()
  const project = 'demo-a'
  const groups = ['north', 'south'].map(name => {
    const host = provision(name, 'inspection')
    const event = { schemaVersion: 1, projectId: project, revision: 1, id: 'decision', type: 'decision',
      actor: 'learner', timestamp: '2026-12-21T12:00Z', source: 'synthetic',
      payload: { text: 'Demo A: ' + name, alternatives: ['Wait'], rationale: 'Inspect' } }
    host.append(event)
    return { host, event }
  })
  let own = 0, denied = 0
  for (const i of [0, 1]) {
    const { host, event } = groups[i]
    const peer = groups[1 - i]
    for (const role of ['learner', 'instructor']) {
      const issue = () => host.issue(role, 'same-user')
      function read(session) {
        assert.deepEqual(evidence.inspect(session, project, event.id), event)
        assert.deepEqual(JSON.parse(evidence.exportJSON(session, project)), [event])
        assert.deepEqual(evidence.search(session, project, 'Demo A'), [event])
        assert.deepEqual(evidence.search(session, project, peer.event.payload.text), [])
        own++
      }
      const original = issue()
      read(original)
      const receipt = host.retire()
      const revoked = () => {
        assert.throws(() => evidence.exportJSON(original, project), /Forbidden/)
        denied++
      }
      revoked()
      assert.deepEqual(evidence.inspect(peer.host.issue(role, 'same-user'), project, event.id), peer.event)
      host.restore(receipt)
      revoked()
      read(issue())
    }
  }
  return { groups: groups.length, scopedReads: own, revokedExports: denied }
}
