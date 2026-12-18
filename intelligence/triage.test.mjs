import { openBlackBox } from '../packages/black-box/index.mjs'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { replayTriage, triageBoard } from './triage.mjs'

const required = ['loads', 'test', 'design']
function fixture() {
  return triageBoard({ schemaVersion: 1, projectId: 'wing', revision: 2, id: 'review',
    scope: 'spar', reviewers: required.map(id => ({ id, kind: 'agent' })) },
  { projectId: 'wing', minimum: 3, required })
}
const finding = (id, position, requirement = 'R1') =>
  ({ id, position, requirement, text: 'evidence-' + id })

test('nothing before last seal; two to one retains dissent and challenge rights', () => {
  const review = fixture()
  const [a,b,c] = review.sessions.map(s => s.sessionId)
  const first = finding('a', 'unmet')
  review.seal(a, [first, finding('other', 'met', 'R2')])
  first.position = 'met'
  review.seal(b, [finding('b', 'met')])
  assert.throws(review.reveal, { message: 'missing seals' })
  review.seal(c, [finding('c', 'met')])
  const { summary, board } = review.reveal()
  assert.deepEqual(summary.disputes, [{ requirement: 'R1', conflictScope: 'across-seats', status: 'human review required',
    findings: ['a','b','c'].map((id, i) => ({ id, actor: required[i],
      position: i ? 'met' : 'unmet', text: 'evidence-' + id })) }])
  assert.ok(board.challenge('a', 'test', 'Recheck load'))
})

test('opposite positions on different requirements do not conflict; withdrawal blocks reveal', () => {
  const review = fixture()
  const [a,b,c] = review.sessions.map(s => s.sessionId)
  review.seal(a, [finding('a', 'met')])
  review.seal(b, [finding('b', 'unmet', 'R2')])
  review.seal(c, [finding('c', 'uncertain')])
  assert.deepEqual(review.reveal().summary.disputes, [])
  const stopped = fixture()
  stopped.withdraw(stopped.sessions[0].sessionId)
  assert.throws(stopped.reveal, /sealed collection/)
})

test('sealed requirements and dissent survive Black Box reopen', () => {
  const review = fixture()
  const [a,b,c] = review.sessions.map(s => s.sessionId)
  for (const invalid of [finding('a', 'approved'), finding('a', 'met', ' R1')])
    assert.throws(() => review.seal(a, [invalid]), /invalid triage labels/)
  const first = finding('a', 'unmet')
  review.seal(a, [first])
  first.position = 'met'
  first.requirement = 'other'
  review.seal(b, [finding('b', 'met')])
  assert.throws(review.reveal, /missing seals/)
  review.seal(c, [finding('c', 'met')])
  const { board, summary, receipt } = review.reveal()
  board.beginVerification()
  const { events } = board.report()
  using dir = mkdtempDisposableSync(join(tmpdir(), 'triage-'))
  const path = join(dir.path, 'history.sqlite')
  const box = openBlackBox({ path })
  try { box.importJSON(JSON.stringify(events)) } finally { box.close() }
  const reopened = openBlackBox({ path })
  try {
    const archive = reopened.exportJSON('wing')
    const saved = JSON.parse(archive)
    assert.deepEqual(replayTriage(receipt, archive), summary)
    for (const patch of [{ projectId: 'other' }, { revision: '2' }, { checkrideId: 'prior' }])
      assert.throws(() => replayTriage({ ...receipt, ...patch }, archive), /receipt mismatch/)
    for (const altered of [archive.replace('unmet', 'met'), JSON.stringify(saved.slice(1)),
      JSON.stringify(saved.toReversed()), archive + ' '])
      assert.throws(() => replayTriage(receipt, altered), /receipt mismatch/)
    assert.deepEqual(saved, events)
    assert.deepEqual(saved.map(e => e.payload.triage), ['unmet', 'met', 'met']
      .map(position => ({ requirement: 'R1', position })))
    assert.deepEqual(saved.map(({ id, actor, payload }) =>
      ({ id, actor, text: payload.text, position: payload.triage.position })),
    summary.disputes[0].findings)
  } finally { reopened.close() }
})

test('uncertain bystanders do not turn one seat’s contradiction into a split', () => {
  for (const [other, expected] of [['uncertain', 'within-seat'], ['met', 'both'], ['unmet', 'both']]) {
    const review = fixture()
    const [a,b,c] = review.sessions.map(s => s.sessionId)
    review.seal(b, [finding('b', other)])
    review.seal(c, [finding('c', 'uncertain'), finding('different', 'met', 'R2')])
    assert.throws(review.reveal, /missing seals/)
    review.seal(a, [finding('first', 'met'), finding('second', 'unmet')])
    const { summary, receipt, board } = review.reveal()
    const { disputes } = summary
    board.beginVerification()
    const archive = JSON.stringify(board.report().events)
    assert.deepEqual(replayTriage(JSON.parse(JSON.stringify(receipt)), archive), summary)
    assert.equal(disputes.length, 1)
    assert.equal(disputes[0].conflictScope, expected)
    assert.equal(disputes[0].status, 'human review required')
    assert.deepEqual(disputes[0].findings.map(f => f.id).sort(), ['b','c','first','second'])
  }
})
