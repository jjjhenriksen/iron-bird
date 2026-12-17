import test from 'node:test'
import assert from 'node:assert/strict'
import { flightBoard, flightPacket } from './smoke.mjs'

test('CR-001: retain seeded objection, timestamps and separate duration defect', () => {
  const packet = flightPacket()
  assert.deepEqual(JSON.parse(JSON.stringify(packet)), packet)
  assert.equal(packet.events[0].payload.injected, true)
  const decision = packet.events.find(e => e.type === 'disposition')
  const evidence = packet.events.find(e => e.id === decision.payload.evidenceIds[0])
  assert.match(evidence.payload.text, /03-14T23:30-07:00 → 2027-03-15T06:15-04:00/)
  assert.deepEqual(packet.conclusions, [
    { findingId:'label', status:'overturned' }, { findingId:'duration', status:'upheld' }
  ])
})

test('challenge is not closure; require independent verification and scoped evidence', () => {
  const { board:b } = flightBoard()
  assert.throws(() => b.verify('label','proof','overturned','trust me'), /missing evidence/)
  const eid = b.evidence('duration','proof','225 min')
  assert.throws(() => b.verify('label','proof','upheld','wrong finding',[eid]), /invalid evidence/)
  for (const actor of ['student','time','dates']) {
    assert.throws(() => b.verify('label',actor,'unknown','self-review'), /independent/)
  }
  assert.throws(() => b.evidence('label','proof','stale',
    { schemaVersion:1, id:'A', projectId:'flight', revision:'1' }), /scope/)
  assert.deepEqual(b.report().conclusions.map(c => c.status), ['disputed','unknown'])
})

test('unresolved escalation shows only structured summaries; resolution removes pending item', () => {
  const { board:b, stamps } = flightBoard()
  const record = { schemaVersion:1, id:'A', projectId:'flight', revision:1, transcript:'restricted' }
  const eid = b.evidence('label','student',stamps,record)
  b.verify('label','proof','inconclusive','Check source',[],{ nextEvidence:'Confirm local dates' })
  assert.deepEqual(b.instructorInbox(), [])
  b.escalate('label','student','Please review', { conversation:'restricted' })
  const [item] = b.instructorInbox()
  assert.equal(item.status, 'inconclusive')
  assert.equal(item.id, 'label')
  assert.doesNotMatch(JSON.stringify(item), /restricted|transcript|conversation/)
  assert.equal(item.timeline.at(-1).type, 'escalation')
  b.verify('label','teacher','overturned','Confirmed local dates',[eid])
  assert.deepEqual(b.instructorInbox(), [])
  assert.throws(() => b.escalate('label','student','again'))
})

for (const status of ['unknown','inconclusive','disputed','stale','blocked','conditionally accepted']) {
  test(status + ': retain unresolved limits through escalation and JSON export', () => {
    const { board:b } = flightBoard()
    const eid = b.evidence('label','proof','Partial timetable')
    const reason = 'Destination offset unconfirmed'
    const limits = { nextEvidence:'Obtain dated arrival record' }
    const submit = (details, text = reason) => b.verify('label','proof',status,text,[eid],details)
    if (status === 'conditionally accepted') {
      assert.throws(() => submit(limits))
      assert.throws(() => submit({ ...limits, conditions:' ' }))
      limits.conditions = 'Simulation only until offset confirmed'
    }
    assert.throws(() => submit(limits, ' '))
    assert.throws(() => submit({ ...limits, nextEvidence:' ' }))
    assert.throws(() => submit(undefined))
    submit({ ...limits, transcript:'restricted' })
    b.escalate('label','student','Review arrival date')
    const expected = { findingId:'label', status, reason, ...limits }
    const [item] = b.instructorInbox()
    const packet = JSON.parse(JSON.stringify(b.report()))
    assert.deepEqual(packet.conclusions[0], expected)
    assert.equal(item.status, status)
    for (const key of ['reason', ...Object.keys(limits)]) assert.equal(item[key], expected[key])
    assert.doesNotMatch(JSON.stringify([item,packet]), /restricted/)
    assert.deepEqual(packet.events.filter(e => e.type === 'disposition').map(e => e.payload),
      [{ findingId:'label', text:reason, outcome:status, evidenceIds:[eid], ...limits }])
  })
}
