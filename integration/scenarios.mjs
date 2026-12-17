import { createCheckride } from '../packages/checkride/index.mjs'
import { flightDemo, inspectionDemo, invalidate } from '../packages/proof/index.mjs'
import { replayPacket } from './bridge.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

function board(projectId, scope, id, text, finding) {
  const required = ['method', 'scope']
  const review = createCheckride({ schemaVersion: 1, projectId, revision: 1,
    id: 'review-' + projectId, scope, injected: [{ id, text }],
    reviewers: required.map(id => ({ id, kind: 'agent' })) }, { required, minimum: 2 })
  for (const task of review.sessions) {
    review.seal(task.sessionId, task.reviewerId === 'method' ? [finding] : [])
  }
  review.reveal()
  return review
}

function archive(path, review, findingId, followups) {
  const packet = review.report()
  const events = [...packet.events]
  for (const [text, record] of followups) {
    assert.equal(record.projectId, packet.projectId)
    events.push({ schemaVersion: 1, projectId: packet.projectId, revision: record.revision,
      id: randomUUID(), type: 'evidence', actor: 'proof', source: 'synthetic follow-up',
      timestamp: new Date().toISOString(), payload: { findingId, text, record } })
  }
  const history = replayPacket({ ...packet, events }, path)
  assert.deepEqual(history.exported, events)
  return { ...packet, mode: 'synthetic fixture; no live sessions', history }
}

export function flight(path) {
  const project = 'synthetic-flight'
  const review = board(project, 'CR-001 local dates and elapsed time', 'label', 'Remove +1 day',
    { id: 'duration', text: 'Elapsed time ignores offsets.' })
  review.challenge('label', 'student', '2027-03-14T23:30-07:00 to 2027-03-15T06:15-04:00 crosses a local date.')
  review.beginVerification()
  const { before, stale, blocked, after } = flightDemo(project)
  const [a,b] = before.cases
  assert.deepEqual(before.cases.map(c => c.actual), [{ minutes: 405, days: 1 }, { minutes: 225, days: 0 }])
  assert.equal(after.status, 'passed')
  const dates = review.evidence('label', 'proof', 'Local calendar comparison', before)
  review.verify('label', 'verifier', 'overturned',
    a.departure + ' → ' + a.arrival + ': +1 local day; B is same day.', [dates])
  review.dissent('label', 'scope', 'UTC dates coincide; keep the local-date rule explicit.')
  const elapsed = review.evidence('duration', 'proof', before.reason, before)
  review.verify('duration', 'verifier', 'upheld',
    'Same instants; A ' + a.actual.minutes + ' vs B ' + b.actual.minutes + ' minutes.', [elapsed])
  return archive(path, review, 'duration', [
    ['Revision 1 result invalidated', stale], ['Without runner', blocked],
    ['Revision 2: A/B ' + after.cases.map(c => c.actual.minutes).join('/') + ' minutes', after]
  ])
}

export function bench(path) {
  const project = 'synthetic-bench'
  const review = board(project, 'CR-002 drawing B, S1 bore', 'nominal', 'Pass at nominal reading',
    { id: 'uncertainty', text: 'The interval crosses the tolerance limit.' })
  review.challenge('nominal', 'student', 'Does 10.04 ± 0.03 mm fit within 9.95–10.05 mm?')
  review.beginVerification()
  const { before, after, stale, transfer, pending } = inspectionDemo(project)
  assert.equal(before.status, 'inconclusive')
  assert.equal(after.status, 'accepted')
  const initial = review.evidence('nominal', 'proof', before.reason, before)
  review.verify('nominal', 'verifier', 'overturned',
    '10.01–10.07 mm crosses 10.05 mm. Inconclusive, not a rejection.', [initial])
  const interval = review.evidence('uncertainty', 'proof', before.reason, before)
  review.verify('uncertainty', 'verifier', 'upheld', 'Original inspection needs new evidence.', [interval])
  return archive(path, review, 'nominal', [
    ['New S1 observation: ' + after.reason, after],
    ...stale.map(record => ['Drawing B evidence stale for C', record]),
    ['Transfer refused', transfer], ['Request S2 inspection', pending]
  ])
}

export function unrelated() {
  const original = flightDemo('synthetic-mixed').after
  const [current] = invalidate([original], [{ projectId: original.projectId, id: 'drawing', revision: 'C' }])
  return { original, current }
}
