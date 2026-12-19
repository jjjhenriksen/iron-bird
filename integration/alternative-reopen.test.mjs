import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openBlackBox } from '../packages/black-box/index.mjs'
import { counterfactualDemo } from '../packages/proof/counterfactual.mjs'

const projectId = 'synthetic-bench'
const findingId = 'acceptance'

function persist(path, stages) {
  const writer = openBlackBox({ path })
  const add = (id, type, payload) => writer.append({
    schemaVersion: 1, projectId, revision: 1, actor: 'fixture', source: 'synthetic Proof replay',
    timestamp: '2026-12-18T12:00:00Z', id, type, payload
  })
  try {
    add(findingId, 'finding', { text: 'Accept S1 bore', injected: false })
    for (const snapshot of stages) {
      const { stage, dependent } = snapshot
      const evidenceIds = []
      if (dependent.observation) {
        const id = stage + '-evidence'
        add(id, 'evidence', { findingId, text: stage, record: dependent.observation })
        evidenceIds.push(id)
      }
      const outcome = dependent.decisionSupported ? 'upheld' :
        dependent.evaluated === 'rejected' ? 'overturned' : 'blocked'
      add(stage + '-disposition', 'disposition', {
        findingId, text: dependent.reason, outcome, evidenceIds, ...snapshot
      })
    }
  } finally { writer.close() }
}

function reopen(path) {
  const reader = openBlackBox({ path })
  try { return reader.trace(projectId, findingId) } finally { reader.close() }
}

test('reopened S1 alternative overturns acceptance using only the conflicting reading', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 's1-'))
  const alternative = join(dir.path, 'alternative.db')
  const baseline = join(dir.path, 'baseline.db')
  const { original, removed, restored, contradictory } = counterfactualDemo()
  persist(alternative, [contradictory])
  persist(baseline, [original, removed, restored])

  function check({ events, disposition, evidence }) {
    const { stage, dependent, unaffected, outcome, evidenceIds, text } = disposition.payload
    assert.equal(outcome, 'overturned', 'expected overturned alternative')
    assert.deepEqual(events.map(e => e.id), [findingId, 'contradictory-evidence', 'contradictory-disposition'])
    assert.equal(disposition.id, 'contradictory-disposition')
    assert.deepEqual({ stage, dependent, unaffected }, contradictory)
    assert.equal(text, contradictory.dependent.reason)
    assert.equal(dependent.claim.verdict, 'accepted')
    assert.equal(dependent.sourceMatched, true)
    assert.equal(dependent.decisionSupported, false)
    assert.equal(dependent.evaluated, 'rejected')
    assert.deepEqual(dependent.interval, [10.07, 10.09])
    assert.deepEqual(evidenceIds, ['contradictory-evidence'])
    assert.deepEqual(evidence.map(e => e.id), evidenceIds)
    const { record } = evidence[0].payload
    assert.deepEqual(record, contradictory.dependent.observation)
    assert.equal(record.specimenId, 'S1')
    assert.equal(record.designRevision, 'B')
    assert.equal(record.id, 'inspection-conflict')
  }

  check(reopen(alternative))
  const substitute = reopen(baseline)
  assert.equal(substitute.disposition.id, 'restored-disposition')
  assert.equal(substitute.disposition.payload.outcome, 'upheld')
  assert.deepEqual(substitute.evidence.map(e => e.id), ['restored-evidence'])
  assert.throws(() => check(substitute), { name: 'AssertionError', message: /expected overturned alternative/ })
})
