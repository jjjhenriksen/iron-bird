import { replayPacket } from './bridge.mjs'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkArchivedFlightHandoff, checkFlightHandoff } from './handoff.mjs'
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

function archiveFixture() {
  const { trace, pins, packet, events } = fixture()
  const prefix = events.slice(0, events.findIndex(e => e.id === trace.disposition.id) + 1)
  const base = { schemaVersion:1, projectId:pins.projectId, revision:2 }
  const steps = [packet.direction, packet.build, packet.rerun].map((record, i) => ({
    ...base, id:[pins.directionId, pins.buildId, pins.runId][i],
    actor:[pins.student, pins.implementer, pins.runner][i], type:'evidence',
    source:'synthetic', timestamp:new Date().toISOString(),
    payload:{ findingId:'duration', text:'Synthetic correction', record }
  }))
  function check(rows) {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'archive-'))
    const archive = { ...base, id:'correction', events:[...prefix, ...rows] }
    const { traces } = replayPacket(archive, join(dir.path, 'history.sqlite'))
    return checkArchivedFlightHandoff(traces.find(t => t.finding.id === 'duration'), pins).status
  }
  return { check, steps, decision:trace.disposition }
}

test('archive rejects wrong actors, missing steps and reordering after SQLite reopen', () => {
  const { check, steps } = archiveFixture()
  assert.equal(check(steps), 'passed')
  for (const i of steps.keys()) {
    const altered = structuredClone(steps)
    altered[i].actor = steps[(i + 1) % 3].actor
    assert.equal(check(altered), 'blocked')
    assert.equal(check(steps.toSpliced(i, 1)), 'blocked')
  }
  assert.equal(check([steps[1], steps[0], steps[2]]), 'blocked')
})

test('reopened correction requires direction tied to the latest upheld decision', () => {
  const { check, steps, decision } = archiveFixture()
  const replacement = { ...decision, id:'replacement' }
  assert.equal(check([replacement, ...steps]), 'blocked')

  const fresh = structuredClone(steps)
  fresh[0].payload.record.dispositionId = replacement.id
  assert.equal(check([replacement, ...fresh]), 'passed')

  const overturned = { ...replacement, payload:{ ...replacement.payload, outcome:'overturned' } }
  assert.equal(check([overturned, ...fresh]), 'blocked')
})
