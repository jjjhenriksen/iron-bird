import test from 'node:test'
import assert from 'node:assert/strict'
import { createCheckride } from './index.mjs'

const required = ['time','dates']
const spec = {
  schemaVersion:1, projectId:'flight', id:'CR-001', revision:1, scope:'elapsed and local dates',
  reviewers:required.map(id => ({ id, kind:'agent' })),
  injected:[{ id:'label', text:'Remove +1 day' }]
}

function assertAssignmentsOnly(tasks, ids) {
  const { schemaVersion, projectId, revision, scope, id:checkrideId } = spec
  assert.deepEqual(tasks, ids.map((sessionId, i) => ({
    schemaVersion, projectId, revision, scope, checkrideId,
    id:sessionId, sessionId, reviewerId:required[i]
  })))
}

test('opaque UUID digits are harmless but extra or overwritten task data is not', () => {
  const [task] = createCheckride(spec, { required }).sessions
  const id = '00000405-0000-4000-8000-000000000000'
  const clean = { ...task, id, sessionId:id }
  assertAssignmentsOnly([clean], [id])
  for (const leak of [{ findings:spec.injected }, { scope:'405 ≠ 225' }, { id:'Remove +1 day' }]) {
    assert.throws(() => assertAssignmentsOnly([{ ...clean, ...leak }], [id]), assert.AssertionError)
  }
})

test('fresh tasks pin scope, seal once and disclose nothing before full collection', () => {
  const b = createCheckride(spec, { required })
  const [a,c] = b.sessions
  assert.notEqual(a.sessionId, c.sessionId)
  assert.notEqual(a.sessionId, createCheckride(spec, { required }).sessions[0].sessionId)
  a.revision = 4
  assert.equal(b.sessions[0].revision, 1)
  const row = { id:'duration', text:'405 ≠ 225', injected:true }
  b.seal(a.sessionId, [row], 'run1')
  row.text = 'changed'
  assert.throws(() => b.seal(a.sessionId, []))
  assert.throws(() => b.seal(c.sessionId, [], 'run1'))
  assert.throws(() => b.seal('other', []))
  assertAssignmentsOnly(b.sessions, [a.sessionId, c.sessionId])
  for (const read of [b.reveal,b.report,b.instructorInbox,b.beginVerification]) assert.throws(read)
  b.seal(c.sessionId, [], 'run2')
  const rows = b.reveal()
  assert.equal(rows[1].payload.text, '405 ≠ 225')
  assert.equal(rows[1].payload.injected, false)
  rows[1].payload.text = 'changed'
  assert.throws(b.reveal)
  assert.throws(b.report)
  assert.throws(() => b.verify('duration','proof','blocked','no runner',[],{ nextEvidence:'Supply rerun log' }))
  b.rebut('duration','dates','Compare offsets')
  b.beginVerification()
  assert.throws(() => b.rebut('duration','dates','late'))
  assert.throws(() => b.dissent('duration','dates','early'))
  b.verify('duration','proof','blocked','no runner',[],{ nextEvidence:'Supply rerun log' })
  b.dissent('duration','dates','Manual review possible')
  const packet = b.report()
  assert.deepEqual(packet.events.map(e => e.type), ['finding','finding','dissent','disposition','dissent'])
  assert.equal(packet.events[1].payload.text, '405 ≠ 225')
  assert.deepEqual(packet.seals.map(s => s.runId), ['run1','run2'])
  assert.throws(() => b.dissent('duration','dates','late'))
  packet.events.pop()
  assert.equal(b.report().events.length, 5)
})

test('withdrawal after two seals requires a fresh three-reviewer collection', () => {
  const ids = [...required, 'units']
  const start = id => createCheckride({
    ...spec, id, injected:[], reviewers:ids.map(id => ({ id, kind:'agent' }))
  }, { required:ids })

  for (const index of [0, 2]) {
    const board = start('original')
    const sessions = board.sessions.map(task => task.sessionId)
    board.seal(sessions[0], [{ id:'prior', text:'Private observation' }])
    board.seal(sessions[1], [])
    assert.throws(() => board.withdraw('unknown'), /unknown session/)
    board.withdraw(sessions[index])
    assert.throws(() => board.seal(sessions[2], []), /expected sealed collection/)
    assert.throws(() => board.reveal(), /expected sealed collection/)
    assert.throws(() => board.report(), /verification required/)
    assert.throws(() => board.instructorInbox(), /not revealed/)

    const fresh = start('replacement')
    assert.throws(() => fresh.seal(sessions[2], []), /unknown/)
    const [a,b,c] = fresh.sessions
    fresh.seal(c.sessionId, [])
    assert.throws(() => fresh.reveal(), /missing seals/)
    fresh.seal(a.sessionId, [])
    fresh.seal(b.sessionId, [{ id:'new', text:'Fresh observation' }])
    assert.deepEqual(fresh.reveal().map(row => row.id), ['new'])
    assert.throws(() => fresh.withdraw(a.sessionId), /expected sealed collection/)
  }
})
