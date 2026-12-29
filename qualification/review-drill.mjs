import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempDisposableSync, readFileSync, writeSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCheckride, instructorReferences } from '../packages/checkride/index.mjs'
import { memoryProvider, openBlackBox, sqliteProvider } from '../packages/black-box/index.mjs'

const projectId = 'demo-a'
const required = ['inspection', 'design']
const spec = { schemaVersion: 1, projectId, revision: 1, id: 'practicum',
  scope: 'Kestrel Works engineering practicum: bore tolerance',
  reviewers: required.map(id => ({ id, kind: 'agent' })) }
const findings = [
  { id: 'limit', text: 'Uncertainty crosses the limit.', triage: { requirement: 'R1', position: 'unmet' } },
  { id: 'nominal', text: 'The reading is in tolerance.', triage: { requirement: 'R1', position: 'met' } }
]

function review(journal = null) {
  const board = createCheckride(spec, { required }, journal)
  const [a, b] = board.sessions
  assert.notEqual(a.sessionId, b.sessionId)
  board.seal(a.sessionId, [findings[0]])
  assert.throws(board.reveal, /missing seals/)
  assert.throws(board.report, /verification required/)
  assert.throws(board.instructorInbox, /not revealed/)
  assert.throws(() => board.seal(a.sessionId, []), /already sealed/)
  assert.deepEqual(board.sessions, [a, b])
  if (journal) assert.deepEqual(journal.replay(projectId), [])
  board.seal(b.sessionId, [findings[1]])
  const before = journal?.replay(projectId)
  const revealed = board.reveal()
  assert.deepEqual(revealed.map(({ id, actor, payload }) => ({ id, actor, ...payload })),
    findings.map((row, i) => ({ ...row, actor: required[i], injected: false, sessionId: [a, b][i].sessionId })))
  return { board, before, revealed }
}

export function separation() {
  const journal = openBlackBox({ provider: memoryProvider() })
  try {
    const { board, before, revealed } = review(journal)
    assert.deepEqual(before, [])
    assert.deepEqual(journal.replay(projectId), revealed)
    board.beginVerification()
    const { seals, isolationEvidence } = board.report()
    assert.equal(seals.length, 2)
    assert.equal(isolationEvidence, 'unattested')
    return { seals: seals.length, beforeReveal: before.length, afterReveal: revealed.length,
      positions: revealed.map(row => row.payload.triage.position), isolationEvidence }
  } finally { journal.close() }
}

const dissent = 'Retain the uncertainty objection.'
function escalatedBoard() {
  const { board } = review()
  board.challenge('limit', 'student', 'Which acceptance rule applies?')
  board.beginVerification()
  const evidence = board.evidence('limit', 'student', 'Bore 10.04 ± 0.02 mm; upper limit 10.05 mm.',
    { schemaVersion: 1, projectId, revision: 1, id: 'bench', transcript: 'restricted fixture' })
  board.verify('limit', 'verifier', 'disputed', 'Acceptance rule missing.', [evidence],
    { nextEvidence: 'Obtain the signed acceptance rule.' })
  board.dissent('limit', 'inspection', dissent)
  assert.deepEqual(board.instructorInbox(), [])
  board.escalate('limit', 'student', 'Please review the rule.')
  return board
}

export function escalation() {
  const board = escalatedBoard()
  const inbox = board.instructorInbox()
  assert.equal(inbox.length, 1)
  const [{ status, timeline, nextEvidence }] = inbox
  assert.equal(status, 'disputed')
  assert.equal(nextEvidence, 'Obtain the signed acceptance rule.')
  const types = timeline.map(row => row.type)
  assert.deepEqual(types, ['challenge', 'evidence', 'disposition', 'dissent', 'escalation'])
  assert.equal(timeline[3].text, dissent)
  assert.equal(timeline[3].actor, 'inspection')
  const grant = { projectId, revision: 1, checkrideId: spec.id, findingId: 'limit',
    recipient: 'instructor', authorized: true, reference: 'conversation:practicum' }
  const lookup = instructorReferences(board, () => grant)
  assert.equal(lookup('student', 'limit'), null)
  const reference = lookup('instructor', 'limit')
  assert.equal(reference, grant.reference)
  grant.authorized = false
  const revoked = lookup('instructor', 'limit')
  assert.equal(revoked, null)
  assert.doesNotMatch(JSON.stringify(board.instructorInbox()), /restricted fixture|transcript|conversation:/)
  return { status, timeline: types, instructorReference: Boolean(reference), afterRevocation: revoked }
}

// Cut a SQLite transaction after the first insert, not just before the call.
// The parent retains the original Checkride packet independently of the journal.
if (import.meta.main && process.argv[2] === '--cut') {
  const rows = JSON.parse(readFileSync(0, 'utf8')).map(row => JSON.stringify(row))
  const db = sqliteProvider(process.argv[3])
  db.commit(projectId, 0, rows.slice(0, 3))
  function* tail() {
    yield rows[3]
    assert.deepEqual(db.read(projectId), rows.slice(0, 4))
    writeSync(1, 'inserted')
    process.kill(process.pid, 'SIGKILL')
  }
  db.commit(projectId, 3, tail())
}

if (import.meta.main && process.argv[2] === '--recover') {
  const archive = readFileSync(0, 'utf8')
  const box = openBlackBox({ path: process.argv[3] })
  try {
    const prior = box.replay(projectId)
    assert.deepEqual(prior, JSON.parse(archive).slice(0, 3))
    const restored = box.importOnceJSON(archive)
    assert.equal(restored, 4)
    const retry = box.importOnceJSON(archive)
    assert.equal(retry, 0)
    console.log(JSON.stringify({ committed: prior.length, restored, retry }))
  } finally { box.close() }
}

export function interruption() {
  const { events } = escalatedBoard().report()
  using dir = mkdtempDisposableSync(join(tmpdir(), 'ib-review-'))
  const path = join(dir.path, 'review.sqlite')
  function child(mode) {
    const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url), mode, path],
      { env: {}, input: JSON.stringify(events), encoding: 'utf8', timeout: 10000, killSignal: 'SIGKILL' })
    assert.ifError(result.error)
    return result
  }
  const cut = child('--cut')
  assert.equal(cut.signal, 'SIGKILL')
  assert.equal(cut.stdout, 'inserted')
  const recovered = child('--recover')
  assert.equal(recovered.status, 0)
  const counts = JSON.parse(recovered.stdout)
  assert.deepEqual(counts, { committed: 3, restored: 4, retry: 0 })
  const box = openBlackBox({ path })
  try {
    const replay = box.replay(projectId)
    assert.deepEqual(replay, events)
    const ordered = replay.map(row => row.payload.kind ?? row.type)
    assert.deepEqual(ordered, ['finding', 'finding', 'challenge', 'evidence', 'disposition', 'dissent', 'escalation'])
    return { signal: cut.signal, ...counts, ordered }
  } finally { box.close() }
}
