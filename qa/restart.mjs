import assert from 'node:assert/strict'
import { sqliteStore } from '../packages/core/storage.mjs'
import { openBlackBox } from '../packages/black-box/index.mjs'
import { inspectionContract, inspect, invalidate } from '../packages/proof/index.mjs'

const projectId = 'synthetic-restart'
const base = { schemaVersion: 1, projectId }
function project(revision) {
  const drawing = revision === 1 ? 'B' : 'C'
  return { ...base, id: 'trial', revision, name: 'Synthetic bore',
    claims: [], dependencies: [], evidence: [],
    configurations: [{ ...base, id: 'build', revision: drawing, specimenId: 'S1',
      designRevision: drawing, asBuilt: drawing, conditions: '21 C' }] }
}

function measure({ revision, configurations: [config] }) {
  const { specimenId, designRevision, asBuilt, conditions } = config
  const scope = { specimenId, designRevision, asBuilt, conditions, dimension: 'width' }
  const contract = inspectionContract(projectId, revision, { ...scope, nominal: 10, tolerance: 0.05 })
  const observation = { ...base, ...scope, revision, id: 'm' + revision, unit: 'mm',
    source: 'bench', author: 'fixture', recordedAt: '2026-12-01T12:0' + revision + ':00Z',
    value: revision === 1 ? 10.1 : 10, expandedUncertainty: 0.01 }
  return { contract, observation, result: inspect(contract, observation) }
}

function event(id, revision, type, text, fields) {
  return { ...base, id, revision, actor: 'fixture', source: 'synthetic',
    timestamp: '2026-12-01T12:0' + revision + ':00Z', type, payload: { text, ...fields } }
}

export function phase(path, action, expectedEvents) {
  const store = sqliteStore(path)
  const box = openBlackBox({ path })
  try {
    const first = project(1)
    const second = project(2)
    if (action === 'start') store.write(first, 0)
    const final = action === 'replay'
    const expected = final ? [first, second] : [first]
    assert.deepEqual(store.events(projectId), expected.map((manifest, i) => ({ sequence: i + 1, manifest })))
    const head = store.read(projectId, 'trial')
    assert.deepEqual(head, expected.at(-1))
    if (action === 'start') {
      const initial = measure(head)
      assert.equal(initial.result.status, 'rejected')
      const prefix = [
        event('defect', 1, 'finding', 'Width outside tolerance', { injected: false, ...initial }),
        event('dispute', 1, 'challenge', 'Check the drawing revision', { findingId: 'defect' })
      ]
      for (const row of prefix) assert.equal(box.append(row), 1)
      return prefix
    }
    const prefix = expectedEvents.slice(0, 2)
    const history = box.replay(projectId)
    assert.deepEqual(history.slice(0, 2), prefix, 'dispute history changed')
    if (final) {
      assert.deepEqual(history, expectedEvents, 'revision history changed')
      assert.deepEqual(box.trace(projectId, 'defect').events, expectedEvents)
      return
    }
    assert.equal(action, 'resume')
    assert.equal(history.length, 2)
    store.write(second, head.revision)
    const fresh = measure(store.read(projectId, 'trial'))
    const [stale] = invalidate([history[0].payload.result], fresh.contract.dependencies)
    assert.equal(stale.status, 'stale')
    assert.equal(fresh.result.status, 'accepted')
    const suffix = [
      event('obsolete', 2, 'disposition', stale.reason, {
        findingId: 'defect', evidenceIds: [], outcome: 'stale' }),
      event('recheck', 2, 'evidence', 'Fresh width on C', { findingId: 'defect', ...fresh })
    ]
    for (const row of suffix) assert.equal(box.append(row), 1)
    assert.deepEqual(box.replay(projectId), [...prefix, ...suffix], 'revision history changed')
    return [...prefix, ...suffix]
  } finally {
    box.close()
    store.close()
  }
}
