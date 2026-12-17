import { createCheckride } from './index.mjs'
import assert from 'node:assert/strict'

export function flightBoard() {
  const required = ['time','dates']
  const board = createCheckride({
    schemaVersion:1, id:'review-A', projectId:'flight', revision:1, scope:'Flight A',
    reviewers:required.map(id => ({ id, kind:'agent' })),
    injected:[{ id:'label', text:'Remove +1 day' }]
  }, { required })
  const [time,dates] = board.sessions
  board.seal(time.sessionId, [{ id:'duration', text:'405 minutes exceeds actual elapsed time' }])
  board.seal(dates.sessionId, [])
  board.reveal()
  const stamps = '2027-03-14T23:30-07:00 → 2027-03-15T06:15-04:00'
  board.challenge('label','student','Local dates differ: ' + stamps)
  board.rebut('label','dates','UTC dates answer a different question')
  board.beginVerification()
  return { board, stamps }
}

export function flightPacket() {
  const { board, stamps } = flightBoard()
  const dates = board.evidence('label','student',stamps)
  board.verify('label','verifier','overturned','Local dates advance one day', [dates])
  const elapsed = board.evidence('duration','proof','UTC 06:30 to 10:15 = 225 minutes; observed 405')
  board.verify('duration','verifier','upheld','Offsets matter for elapsed minutes', [elapsed])
  return board.report()
}

if (import.meta.main) {
  assert.deepEqual(flightPacket().conclusions.map(c => c.status), ['overturned','upheld'])
}
