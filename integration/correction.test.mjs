import { replayBuildProvenance } from '../packages/black-box/index.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateEnvelope } from '../packages/core/index.mjs'
import { flightContract, verifyFlight } from '../packages/proof/index.mjs'
import { flightHandoffFixture } from './handoff-fixture.mjs'
import { checkArchivedFlightHandoff } from './handoff.mjs'
import { replayPacket } from './bridge.mjs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

// Fixed test fixture only. Never execute a submitted build or archive content.
const source = `const cases = JSON.parse(process.argv[2])
console.log(JSON.stringify(cases.map(({ id, departure, arrival }) => ({
  id,
  minutes: (Date.parse(arrival) - Date.parse(departure)) / 60000,
  days: (Date.parse(arrival.slice(0, 10)) - Date.parse(departure.slice(0, 10))) / 86400000
}))))
`
const reviewed = '77d5a37805d8c87dbdeb1f77a63d6b040263a356d92030b7250c798f4ed26e92'

function measure(bytes, contract, launch = execFileSync) {
  if (createHash('sha256').update(bytes).digest('hex') !== reviewed)
    throw Error('Unreviewed fixture')
  const inputs = contract.cases.map(({ id, departure, arrival }) => ({ id, departure, arrival }))
  return JSON.parse(launch(process.execPath, ['--input-type=module', '-', JSON.stringify(inputs)],
    { input: bytes, encoding: 'utf8', env: {}, timeout: 5000, maxBuffer: 4096 }))
}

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
  pins.sha256 = reviewed
  packet.build.implementation.sha256 = reviewed
  append(pins.buildId, pins.implementer, 'Compare offset-aware instants', packet.build)
  const contract = flightContract(projectId, base.revision)
  const measured = measure(Buffer.from(source), contract)
  const result = verifyFlight(contract, { authorized: true,
    runner: ({ id }) => measured.find(row => row.id === id) })
  assert.equal(result.status, 'passed')
  append(pins.runId, pins.runner, 'Rerun both cases', {
    buildId: pins.buildId, implementation: { ...packet.build.implementation }, runner: pins.runner,
    runId: pins.runId, contract, outputs: measured
  })
  return { archive: { ...base, events }, pins, original: trace.evidence[0].payload.record }
}

function outputs(record) {
  return record.cases.map(({ id, actual }) => ({ id, ...actual }))
}

function reopenedTrace({ archive }) {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'correction-'))
  const { exported, traces } = replayPacket(archive, join(dir.path, 'history.sqlite'))
  assert.deepEqual(exported, archive.events)
  return traces.find(t => t.finding.id === 'duration')
}

function reopen(fixture) {
  return checkArchivedFlightHandoff(reopenedTrace(fixture), fixture.pins)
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

test('changed bytes never launch; relabeled rerun cannot reuse good measurements', () => {
  checkBuildProvenance()
  let launched = false
  assert.throws(() => measure(Buffer.from(source + ' '), flightContract('flight', 2),
    () => { launched = true }), /Unreviewed fixture/)
  assert.equal(launched, false)
  const fixture = chain()
  fixture.archive.events.at(-1).payload.record.implementation.sha256 = 'b'.repeat(64)
  assert.equal(reopen(fixture).status, 'blocked')
})

function checkBuildProvenance() {
  const fixture = chain()
  const { pins } = fixture
  const original = { projectId: pins.projectId, revision: 1, buildId: 'old', sha256: 'b'.repeat(64) }
  const replay = (input, before = original, after = pins) =>
    replayBuildProvenance(reopenedTrace(input), before, after)
  assert.deepEqual(replay(fixture), { mode: 'synthetic', authenticated: false, status: 'evidenced' })
  assert.equal(replay(fixture, null).status, 'missing')
  assert.equal(replay(fixture, { ...original, buildId: pins.buildId }).status, 'reused')
  assert.equal(replay(fixture, { ...original, projectId: 'other' }).status, 'mismatch')
  assert.equal(replay(fixture, original, { ...pins, sha256: 'c'.repeat(64) }).status, 'mismatch')
  const missing = structuredClone(fixture)
  missing.archive.events.splice(-2, 1)
  assert.equal(replay(missing).status, 'missing')
  const rows = fixture.archive.events
  rows.at(-1).payload.record.implementation.sha256 = original.sha256
  assert.equal(replay(fixture).status, 'mismatch')
  rows.at(-2).payload.record.implementation.sha256 = original.sha256
  assert.equal(replay(fixture).status, 'reused')
  assert.equal(replay(fixture, original, { ...pins, sha256: original.sha256 }).status, 'reused')
}
