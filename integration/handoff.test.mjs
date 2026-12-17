import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { flight } from './scenarios.mjs'
import { checkFlightHandoff } from './handoff.mjs'

function fixture() {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'handoff-'))
  const { projectId, history } = flight(join(dir.path, 'history.sqlite'))
  const [label, trace] = history.traces
  const pins = { projectId, authorized:true, student:'student', directionId:'choice',
    buildId:'build', runId:'check', implementer:'builder', runner:'verifier', sha256:'a'.repeat(64) }
  const after = trace.events.at(-1).payload.record
  const implementation = { id:'flight-implementation', revision:2, sha256:pins.sha256 }
  const direction = { id:'choice', student:'student', projectId, findingId:'duration',
    dispositionId:trace.disposition.id, action:'correct-duration', revision:2 }
  const build = { projectId, directionId:'choice', runId:'build', implementer:'builder', implementation }
  const rerun = { buildId:'build', runId:'check', runner:'verifier', implementation:{ ...implementation },
    contract:after.contract, outputs:after.cases.map(({ id, actual }) => ({ id, ...actual })) }
  return { trace, label, pins, packet:{ direction, build, rerun } }
}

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
