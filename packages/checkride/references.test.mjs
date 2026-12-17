import test from 'node:test'
import assert from 'node:assert/strict'
import { instructorReferences } from './index.mjs'
import { flightBoard } from './smoke.mjs'

function fixture() {
  const { board } = flightBoard()
  board.escalate('label', 'student', 'Please review')
  const [{ projectId, revision, checkrideId }] = board.instructorInbox()
  const grant = { projectId, revision, checkrideId, findingId:'label', recipient:'teacher',
    authorized:true, reference:'conversation:flight-A', transcript:'private fixture' }
  return { board, grant }
}

test('look up a reference without copying conversation data into the packet', () => {
  const { board, grant } = fixture()
  const before = board.instructorInbox()
  const lookup = instructorReferences(board, () => grant)
  assert.equal(lookup('teacher', 'label'), grant.reference)
  assert.equal(lookup('other', 'label'), null)
  assert.equal(lookup('teacher', 'duration'), null)
  grant.authorized = false
  assert.equal(lookup('teacher', 'label'), null)
  assert.deepEqual(board.instructorInbox(), before)
  assert.doesNotMatch(JSON.stringify([before, board.report()]), /private fixture|conversation:flight-A/)
})

test('deny missing, mismatched or malformed grants', () => {
  const { board, grant } = fixture()
  for (const patch of [{ projectId:'other' }, { revision:'1' }, { checkrideId:'other' },
    { findingId:'duration' }, { authorized:'true' }, { authorized:undefined },
    { reference:'private fixture' }]) {
    const lookup = instructorReferences(board, () => ({ ...grant, ...patch }))
    assert.equal(lookup('teacher', 'label'), null)
  }
  for (const reader of [undefined, () => null]) {
    assert.equal(instructorReferences(board, reader)('teacher', 'label'), null)
  }
})
