import test from 'node:test'
import assert from 'node:assert/strict'
import { triageBoard } from './triage.mjs'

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
  assert.deepEqual(summary.disputes, [{ requirement: 'R1', status: 'human review required',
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
