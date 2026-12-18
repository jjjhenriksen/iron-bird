import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateEnvelope } from '../packages/core/index.mjs'
import { flightContract, verifyFlight } from '../packages/proof/index.mjs'
import { flightHandoffFixture } from './handoff-fixture.mjs'
import { checkFlightHandoff } from './handoff.mjs'
import { replayPacket } from './bridge.mjs'

// Retain only the original adjudication from the synthetic Checkride.
// Run the corrected implementation after recording the direction and build.
function chain() {
  const { trace, events: originalEvents, pins, packet } = flightHandoffFixture()
  const { projectId } = pins
  const base = validateEnvelope({ schemaVersion: 1, projectId, revision: 2, id: 'correction' })
  const end = originalEvents.findIndex(e => e.id === trace.disposition.id)
  assert.ok(end >= 0)
  const events = originalEvents.slice(0, end + 1)
  assert.ok(events.some(e => e.type === 'challenge'))
  assert.equal(trace.evidence[0].payload.record.status, 'failed')
  function append(id, actor, text, record) {
    events.push({ ...base, id, actor, type: 'evidence', source: 'synthetic',
      timestamp: new Date().toISOString(), payload: { text, findingId: 'duration', record } })
  }
  append(pins.directionId, pins.student, 'Correct elapsed time only', packet.direction)
  append(pins.buildId, pins.implementer, 'Compare offset-aware instants', packet.build)
  const contract = flightContract(projectId, base.revision)
  const result = verifyFlight(contract, { authorized: true, runner: ({ departure, arrival }) => ({
    minutes: (Date.parse(arrival) - Date.parse(departure)) / 60000,
    days: (Date.parse(arrival.slice(0, 10)) - Date.parse(departure.slice(0, 10))) / 86400000
  }) })
  assert.equal(result.status, 'passed')
  append(pins.runId, pins.runner, 'Rerun both cases', {
    buildId: pins.buildId, implementation: packet.build.implementation, runner: pins.runner,
    runId: pins.runId, contract, outputs: outputs(result)
  })
  return { archive: { ...base, events }, pins, original: trace.evidence[0].payload.record }
}

function outputs(record) {
  return record.cases.map(({ id, actual }) => ({ id, ...actual }))
}

function reopen({ archive, pins }) {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'correction-'))
  const { exported, traces } = replayPacket(archive, join(dir.path, 'history.sqlite'))
  assert.deepEqual(exported, archive.events)
  const trace = traces.find(t => t.finding.id === 'duration')
  const steps = trace.events.slice(-3)
  assert.deepEqual(steps.map(e => [e.id, e.actor, e.revision]), [
    [pins.directionId, pins.student, 2], [pins.buildId, pins.implementer, 2], [pins.runId, pins.runner, 2]
  ])
  const [direction, build, rerun] = steps.map(e => e.payload.record)
  return checkFlightHandoff(trace, pins, { direction, build, rerun })
}

test('synthetic directed correction survives SQLite reopen and Proof recheck', () => {
  const result = reopen(chain())
  assert.equal(result.status, 'passed')
  assert.deepEqual(outputs(result.proof), [
    { id: 'A', minutes: 225, days: 1 }, { id: 'B', minutes: 225, days: 0 }
  ])
})

test('reopened handoff blocks original contract and fails relabeled old measurements', () => {
  const fixture = chain()
  const rerun = fixture.archive.events.at(-1).payload.record
  rerun.outputs = outputs(fixture.original)
  assert.equal(reopen(fixture).status, 'failed')
  rerun.contract = fixture.original.contract
  assert.equal(reopen(fixture).status, 'blocked')
})
