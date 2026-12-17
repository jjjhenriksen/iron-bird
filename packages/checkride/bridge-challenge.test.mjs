import test from 'node:test'
import assert from 'node:assert/strict'
import { bridgeChallenge } from './bridge-challenge.mjs'
import { holdContract } from '../proof/bridge-hold.mjs'
import { openBlackBox, memoryProvider } from '../black-box/index.mjs'
import { syntheticTrade } from '../black-box/trade.mjs'

const { projectId, revision, specimen, adhesive, cure } = holdContract
const nextCheck = 'Review the 2026-12-16T14:00:00Z synthetic hold record for specimen A and inspect joint failure notes.'
const direction = { projectId, revision, specimen, adhesive, cure, nextCheck }

test('CR-003: replay the challenge, dissent and directed check without resolving the dispute', () => {
  const report = JSON.parse(JSON.stringify(bridgeChallenge('student', direction)))
  const box = openBlackBox({ provider:memoryProvider() })
  box.importJSON(JSON.stringify(report.events))
  const replay = box.replay(projectId)
  box.close()
  assert.deepEqual(replay, report.events)
  const [finding, challenge, evidence, disposition, minority] = replay
  assert.deepEqual(report.events.map(e => e.type), ['finding','challenge','evidence','disposition','dissent'])
  assert.equal(finding.actor, 'structures')
  assert.match(finding.payload.text, /strength remains unverified/)
  for (const e of report.events.slice(1)) {
    assert.equal(e.payload.findingId, finding.id)
    assert.equal(e.projectId, projectId)
    assert.equal(e.revision, revision)
  }
  assert.equal(challenge.actor, 'student')
  assert.ok(challenge.payload.text.includes(nextCheck))
  const record = evidence.payload.record
  assert.equal(record.challengeId, challenge.id)
  for (const [key,value] of Object.entries(direction)) assert.equal(record[key], value)
  const trade = syntheticTrade()
  for (const key of ['projectId','revision','id','timestamp']) assert.equal(record.trade[key], trade[key])
  assert.equal(record.trade.chosen, trade.payload.chosen)
  assert.ok(trade.payload.assumptions.includes(record.trade.assumption))
  assert.equal(disposition.payload.outcome, 'disputed')
  assert.equal(minority.actor, 'materials')
  assert.equal(minority.payload.kind, 'dissent')
  assert.match(minority.payload.text, /Retain the fully cured assumption/)
  assert.equal(report.conclusions[0].status, 'disputed')
  assert.equal(report.conclusions[0].nextEvidence, nextCheck)
})

test('neither reviewer can direct the next check by claiming the student role', () => {
  for (const actor of ['structures','materials','verifier',undefined]) {
    assert.throws(() => bridgeChallenge(actor, { ...direction, actor:'student' }), /student direction/)
  }
})

test('reject trade scope, revision drift, specimen changes and empty direction', () => {
  for (const patch of [{ projectId:'stick-bridge' }, { revision:'A' }, { revision:2 }, { revision:'1' },
    { specimen:'B' }, { adhesive:'glue-2' }, { cure:'unknown' }, { revision:undefined }]) {
    assert.throws(() => bridgeChallenge('student', { ...direction, ...patch }), /wrong bridge scope/)
  }
  assert.throws(() => bridgeChallenge('student', { ...direction, nextCheck:' ' }), /nonblank/)
})
