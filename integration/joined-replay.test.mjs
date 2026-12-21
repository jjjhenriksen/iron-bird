import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { triageBoard, replayTriage } from '../intelligence/triage.mjs'
import { counterfactualDemo } from '../packages/proof/counterfactual.mjs'
import { openBlackBox, memoryProvider } from '../packages/black-box/index.mjs'

const projectId = 'synthetic-bench'
const pin = { schemaVersion: 1, projectId, revision: 1 }
const findingId = 'acceptance'

function reveal() {
  const required = ['method', 'scope']
  const review = triageBoard({ ...pin, id: 'inspection', scope: 'S1 drawing B',
    reviewers: required.map(id => ({ id, kind: 'agent' })) }, { projectId, minimum: 2, required })
  const sessions = structuredClone(review.sessions)
  const texts = ['Accept S1 bore', 'Dissent: verify the interval']
  for (const [i, seat] of sessions.entries()) {
    assert.equal(review.seal(seat.sessionId, [{ id: i ? 'objection' : findingId,
      text: texts[i], requirement: 'bore', position: i ? 'unmet' : 'met' }]), undefined)
    assert.deepEqual(review.sessions, sessions)
    assert.deepEqual(Object.keys(review).sort(), ['reveal', 'seal', 'sessions', 'withdraw'])
    if (!i) assert.throws(review.reveal, { message: 'missing seals' })
  }
  const { summary, receipt, board } = review.reveal()
  assert.deepEqual(summary.disputes[0].findings.map(f => f.text), texts)
  board.beginVerification()
  const { events } = board.report()
  assert.deepEqual(replayTriage(receipt, JSON.stringify(events)), summary)
  return events
}

const expected = {
  original: ['accepted', 'upheld', [10.02, 10.04]],
  removed: ['blocked', 'blocked', null],
  restored: ['accepted', 'upheld', [10.02, 10.04]],
  contradictory: ['rejected', 'overturned', [10.07, 10.09]]
}

function append(box, { stage, dependent, unaffected }) {
  const add = (type, payload) => box.append({ ...pin, type, id: stage + '-' + type,
    timestamp: new Date().toISOString(), actor: 'fixture', source: 'synthetic Proof replay',
    payload: { findingId, ...payload } })
  const evidenceIds = []
  if (dependent.observation) {
    add('evidence', { text: stage, record: dependent.observation })
    evidenceIds.push(stage + '-evidence')
  }
  const outcome = dependent.decisionSupported ? 'upheld' :
    dependent.evaluated === 'rejected' ? 'overturned' : 'blocked'
  add('disposition', { text: dependent.reason, outcome, evidenceIds, stage, dependent, unaffected })
  return box.exportJSON(projectId)
}

function verifyPrefix(json, stage, history, snapshot) {
  const reader = openBlackBox({ provider: memoryProvider() })
  try {
    reader.importJSON(json)
    assert.deepEqual(reader.replay(projectId), history)
    const { disposition, evidence } = reader.trace(projectId, findingId)
    const [verdict, outcome, interval] = expected[stage]
    const { dependent, unaffected } = disposition.payload
    assert.equal(disposition.id, stage + '-disposition')
    assert.equal(disposition.payload.outcome, outcome)
    assert.deepEqual({ stage: disposition.payload.stage, dependent, unaffected }, snapshot)
    assert.equal(dependent.evaluated, verdict)
    assert.equal(dependent.decisionSupported, verdict === 'accepted')
    assert.equal(dependent.sourceMatched, stage !== 'removed')
    assert.deepEqual(dependent.interval, interval)
    assert.equal(dependent.claim.verdict, 'accepted')
    assert.equal(unaffected.observation.specimenId, 'S1')
    assert.equal(unaffected.observation.designRevision, 'B')
    assert.equal(unaffected.sourceMatched, true)
    assert.deepEqual(unaffected.interval, [10.01, 10.07])
    assert.equal(unaffected.evaluated, 'inconclusive')
    assert.equal(unaffected.decisionSupported, false)
    const ids = stage === 'removed' ? [] : [stage + '-evidence']
    assert.deepEqual(disposition.payload.evidenceIds, ids)
    assert.deepEqual(evidence.map(e => e.id), ids)
    assert.deepEqual(evidence[0]?.payload.record ?? null, dependent.observation)
  } finally { reader.close() }
}

test('synthetic S1 evidence removal changes support, not sealed history', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'joined-'))
  const path = join(dir.path, 'history.db')
  const demo = counterfactualDemo()
  const findings = reveal()
  const stages = ['original', 'removed', 'restored']
  const writer = openBlackBox({ path })
  let prefixes
  try {
    for (const event of findings) writer.append(event)
    prefixes = stages.map(stage => append(writer, demo[stage]))
  } finally { writer.close() }

  const reopened = openBlackBox({ path })
  let history
  try { history = reopened.replay(projectId) } finally { reopened.close() }
  for (const event of history) {
    assert.equal(event.projectId, projectId)
    assert.equal(event.revision, 1)
  }
  assert.deepEqual(history.slice(0, findings.length), findings)
  assert.deepEqual(history.slice(findings.length).map(e => e.id), [
    'original-evidence', 'original-disposition', 'removed-disposition',
    'restored-evidence', 'restored-disposition'
  ])
  assert.deepEqual(demo.restored.dependent, demo.original.dependent)
  assert.deepEqual(demo.removed.dependent.claim, demo.original.dependent.claim)
  for (const [i, stage] of stages.entries()) {
    assert.deepEqual(demo[stage].unaffected, demo.original.unaffected)
    verifyPrefix(prefixes[i], stage, history.slice(0, findings.length + [2, 3, 5][i]), demo[stage])
  }
  const check = json => verifyPrefix(json, 'restored', history, demo.restored)
  assert.throws(() => check(prefixes[0]), assert.AssertionError)
  const erased = history.filter(e => e.id !== 'removed-disposition')
  assert.throws(() => check(JSON.stringify(erased)), assert.AssertionError)
  const swapped = history.slice()
  swapped.splice(-3, 3, history.at(-2), history.at(-1), history.at(-3))
  assert.throws(() => check(JSON.stringify(swapped)), assert.AssertionError)

  // Separate alternative, not a fourth observation in the restored history.
  const alternative = openBlackBox({ provider: memoryProvider() })
  try {
    for (const event of findings) alternative.append(event)
    const json = append(alternative, demo.contradictory)
    verifyPrefix(json, 'contradictory', alternative.replay(projectId), demo.contradictory)
  } finally { alternative.close() }
})
