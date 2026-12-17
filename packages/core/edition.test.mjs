import test from 'node:test'
import assert from 'node:assert/strict'
import { traceEdition } from './index.mjs'

const record = id => ({ schemaVersion: 1, projectId: 'fixture', id, revision: 1 })
const pin = { configurationId: 'build', configurationRevision: 1 }
const provenance = { author: 'fixture', source: 'synthetic', recordedAt: '2026-12-16T12:00Z' }
const snapshot = {
  ...record('snapshot'), name: 'Bench',
  configurations: [{ ...record('build'), specimenId: 'S1', designRevision: 'B',
    asBuilt: 'B', conditions: '20 C' }],
  claims: ['bore', 'fit', 'finish'].map(id => ({ ...record(id), ...pin,
    statement: id, scope: 'S1', assumptions: ['ambient'], limits: [] })),
  evidence: [{ ...record('reading'), ...pin, ...provenance, claimId: 'bore',
    claimRevision: 1, result: 'inconclusive' }],
  decisions: [{ ...record('hold'), ...provenance, claimId: 'bore', claimRevision: 1,
    decision: 'remeasure', argument: { premise: 'ambient', reasoning: 'check again',
      evidenceId: 'reading', evidenceRevision: 1 } }],
  dependencies: [{ ...record('link'), fromId: 'fit', fromRevision: 1,
    toId: 'reading', toRevision: 1 }]
}
const metric = { criterion: 'diameter', unit: 'mm' }
const clauses = ['project', 'institution', 'regulator'].map((authority, i) => ({
  ...metric, authority, document: 'demo-' + i, clause: '4', edition: 'A',
  low: 10, high: i === 0 ? 11 : 13
}))
const binding = { ...record('rules'), ...metric, snapshotId: snapshot.id,
  claimId: 'bore', claimRevision: 1, clauses }
const next = { ...clauses[1], edition: 'B', low: 12 }

test('trace a new institutional limit through evidence without rewriting the decision', () => {
  const before = JSON.stringify([snapshot, binding])
  const result = JSON.parse(JSON.stringify(traceEdition(snapshot, binding, next)))
  assert.deepEqual(result.claims, [{ id: 'bore', revision: 1 }, { id: 'fit', revision: 1 }])
  assert.deepEqual(result.decisions, [{ id: 'hold', revision: 1 }])
  assert.deepEqual(result.conflicts, [['project', 'institution']])
  assert.equal(result.status, 'unresolved conflict')
  assert.deepEqual(result.current, [clauses[0], next, clauses[2]])
  assert.deepEqual(result.binding, binding)
  assert.equal(JSON.stringify([snapshot, binding]), before)
})

test('touching limits still require review but do not conflict', () => {
  const result = traceEdition(snapshot, binding, { ...next, low: 11 })
  assert.deepEqual(result.conflicts, [])
  assert.equal(result.status, 'review required')
})

test('reject unrelated rules and stale applicability', () => {
  for (const patch of [{ projectId: 'other' }, { revision: 2 }, { snapshotId: 'unknown' },
    { claimRevision: '1' }, { claimId: 'missing' }, { clauses: [...clauses, clauses[1]] }])
    assert.throws(() => traceEdition(snapshot, { ...binding, ...patch }, next), TypeError)
  for (const patch of [{ document: 'other' }, { clause: '3' }, { edition: 'A' },
    { criterion: 'length' }, { unit: 'in' }, { low: 14 }])
    assert.throws(() => traceEdition(snapshot, binding, { ...next, ...patch }), TypeError)
})

test('converging edition impacts list D once and leave unrelated E alone', () => {
  const claims = ['A','B','C','D','E'].map(id => ({ ...snapshot.claims[0], id, statement:id }))
  const edge = (fromId, toId) => ({
    ...record(fromId + '-' + toId), fromId, toId, fromRevision:1, toRevision:1
  })
  // Every ordered subset of the four edges, including the empty graph.
  function check(dependencies, unused) {
    const manifest = { ...snapshot, claims, dependencies, evidence:[], decisions:[] }
    const before = structuredClone(manifest)
    const ids = new Set(dependencies.map(row => row.id))
    const expected = ['A']
    if (ids.has('B-A')) expected.push('B')
    if (ids.has('C-A')) expected.push('C')
    if ((ids.has('B-A') && ids.has('D-B')) || (ids.has('C-A') && ids.has('D-C'))) expected.push('D')
    const result = traceEdition(manifest, { ...binding, claimId:'A' }, next)
    assert.deepEqual(result.claims.map(row => row.id).sort(), expected, [...ids].join(', '))
    assert.deepEqual(manifest, before)
    let count = 1
    for (const link of unused) {
      count += check([...dependencies, link], unused.filter(row => row !== link))
    }
    return count
  }
  assert.equal(check([], [edge('B','A'), edge('C','A'), edge('D','B'), edge('D','C')]), 65)
})
