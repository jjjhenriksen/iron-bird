import test from 'node:test'
import assert from 'node:assert/strict'
import { checkFlightHandoff } from './handoff.mjs'
import { flightHandoffFixture as fixture } from './handoff-fixture.mjs'

test('link reopened flight decision to a separately checked revision, not a reported pass', () => {
  const { trace, pins, packet } = fixture()
  const result = checkFlightHandoff(trace, pins, packet)
  assert.equal(result.status, 'passed')
  assert.equal(result.mode, 'synthetic')
  assert.equal(result.proof.run.runId, 'check')
  packet.rerun.status = 'passed'
  packet.rerun.outputs[0].minutes = 405
  assert.equal(checkFlightHandoff(trace, pins, packet).status, 'failed')
})

test('reject substituted findings, missing direction, replay and self-verification', () => {
  const { trace, label, pins, packet } = fixture()
  assert.equal(checkFlightHandoff(label, pins, packet).status, 'blocked')
  for (const change of [
    p => { delete p.direction }, p => { p.direction.findingId = 'label' },
    p => { p.direction.dispositionId = 'other' }, p => { p.direction.student = 'builder' },
    p => { p.build.directionId = 'other' }, p => { p.rerun.buildId = 'other' },
    p => { p.build.implementation.sha256 = 'b'.repeat(64) },
    p => { p.rerun.contract.revision = 1 },
    p => { p.rerun.implementation.sha256 = 'b'.repeat(64) },
    (p, r) => { p.rerun.runId = r.runId = 'build' },
    (p, r) => { p.rerun.runner = r.runner = 'builder' },
    (p, r) => { r.authorized = false }
  ]) {
    const copy = structuredClone(packet)
    const review = { ...pins }
    change(copy, review)
    assert.equal(checkFlightHandoff(trace, review, copy).status, 'blocked', String(change))
  }
})
