import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { composeProject } from '../templates/projects/index.mjs'
import civil from '../templates/projects/civil.json' with { type: 'json' }
import education from '../templates/projects/education.json' with { type: 'json' }
import { bridgeBrief, validateBridgeBrief } from '../packages/core/bridge-brief.mjs'
import { preflightDuties } from '../packages/checkride/duties.mjs'
import { bridgeChallenge } from '../packages/checkride/bridge-challenge.mjs'
import { openBlackBox } from '../packages/black-box/index.mjs'
import { syntheticTrade, replayTrade } from '../packages/black-box/trade.mjs'
import { replayBridgeHistory } from '../packages/black-box/bridge-history.mjs'
import { holdContract } from '../packages/proof/bridge-hold.mjs'
import { compareBridge } from '../packages/proof/bridge-comparison.mjs'
import { invalidate } from '../packages/proof/records.mjs'
import { instant } from '../packages/proof/inspection.mjs'
import { reviewDraft } from '../skills/bridge-test-card/review.mjs'
import { bridgeLimits } from '../integration/bridge-limits.mjs'

const tradePin = { projectId: 'stick-bridge', revision: 'A', id: 'truss-selection',
  timestamp: '2026-12-16T12:00Z', chosen: 'Warren', assumption: 'Fully cured joints' }
const A = { projectId: 'synthetic-stick-bridge', revision: 1, specimen: 'A', adhesive: 'glue-1', cure: 'cured' }
const B = { ...A, specimen: 'B', adhesive: 'glue-2', cure: 'unknown' }
const observedAt = '2026-12-16T14:00:00Z'
const nextCheck = 'Review the ' + observedAt + ' synthetic hold for A and request joint and cure records.'

function worksheet(skill) {
  const url = new URL('../skills/' + skill + '/SKILL.md', import.meta.url)
  return JSON.parse(readFileSync(url, 'utf8').split('```json')[1].split('```')[0])
}

function build({ projectId, revision, ...configuration }, timestamp) {
  return { schemaVersion: 1, projectId, revision, id: 'build-' + configuration.specimen,
    timestamp, type: 'finding', actor: 'Synthetic builder', source: 'Synthetic build log',
    payload: { ...configuration, text: 'As built', injected: false, kind: 'bridge-build' } }
}

export function scenario() {
  const first = build(A, '2026-12-16T13:00:00Z')
  const observation = {
    ...first, id: 'hold-A', type: 'evidence', actor: 'Synthetic observer',
    timestamp: observedAt, source: 'Synthetic hold log',
    payload: { specimen: A.specimen, adhesive: A.adhesive, cure: A.cure,
      kind: 'bridge-observation', findingId: first.id, text: 'Synthetic hold and weighing',
      hold: { contractId: 'load', spanMm: 500, supports: 'simple', placement: 'midspan',
        kind: 'hold', supervised: true, continuous: true, end: 'supported',
        minGrams: 20000, maxGrams: 20010, minMs: 60000, maxMs: 60100 },
      mass: { kind: 'weighing', grams: 417, source: 'Synthetic scale log' } }
  }
  return {
    brief: { ...bridgeBrief }, trade: syntheticTrade(), card: worksheet('bridge-test-card'),
    risk: worksheet('iron-bird-fmea'),
    events: bridgeChallenge('student', { ...A, nextCheck }).events,
    first, observation, replacement: build(B, '2026-12-16T15:00:00Z'),
    calibration: { id: 'fixture', revision: 1, source: 'Synthetic validity assumption only',
      recordedAt: '2026-12-16T10:00:00Z', validUntil: '2026-12-17T00:00:00Z' }
  }
}

function reopen(data, read) {
  const dir = mkdtempSync(join(tmpdir(), 'cr003-'))
  try {
    const path = join(dir, 'history.sqlite')
    const writer = openBlackBox({ path })
    try {
      writer.append(data.trade)
      writer.importJSON(JSON.stringify([...data.events, data.first, data.observation, data.replacement]))
    } finally { writer.close() }
    const reader = openBlackBox({ path })
    try { return read(reader) } finally { reader.close() }
  } finally { rmSync(dir, { recursive: true }) }
}

function review(box) {
  const trade = replayTrade(box, tradePin.projectId, tradePin.id)
  const { projectId, revision, id, timestamp, payload } = trade.decision
  assert.deepEqual({ projectId, revision, id, timestamp, chosen: trade.chosen,
    assumption: payload.assumptions.find(a => a === tradePin.assumption) }, tradePin)
  assert.equal(trade.rejected, 'Pratt')
  // Checkride timestamps describe this replay, not physical observation times.
  const { events } = box.trace(A.projectId, 'joint-strength')
  assert.deepEqual(events.map(e => e.type), ['finding', 'challenge', 'evidence', 'disposition', 'dissent'])
  for (const event of events) assert.equal(event.revision, A.revision)
  const [finding, challenge, evidence, disposition, dissent] = events
  assert.equal(challenge.actor, 'student')
  assert.equal(evidence.actor, 'student')
  assert.deepEqual(evidence.payload.record, { schemaVersion: 1, id: 'bridge-direction',
    ...A, trade: tradePin, challengeId: challenge.id, nextCheck })
  assert.equal(disposition.payload.outcome, 'disputed')
  assert.equal(dissent.actor, 'materials')
  assert.match(dissent.payload.text, /Retain the fully cured assumption.*not for accepting a load claim/)
  return { trade, finding, dissent, disposition, direction: evidence.payload.record }
}

function compare(box, trade, brief) {
  const timeline = replayBridgeHistory(box, A)
  assert.deepEqual(timeline.map(row => row.event.id), ['build-A', 'hold-A'])
  const { timestamp, actor, source, payload } = timeline[1].event
  assert.equal(timestamp, observedAt)
  assert.equal(timeline[1].predatesBuild, false)
  assert.equal(timeline[0].event.timestamp, '2026-12-16T13:00:00Z')
  const hold = { ...A, author: actor, source, recordedAt: timestamp, ...payload.hold }
  const mass = { ...A, ...payload.mass }
  assert.equal(hold.recordedAt, timestamp)
  assert.equal(hold.source, source)
  const result = compareBridge({ hold, mass })
  assert.equal(result.hold.load.status, 'accepted')
  const forecast = trade.decision.payload.forecasts.find(row => row.truss === trade.chosen)
  assert.deepEqual([forecast.loadKg * 1000, forecast.massG, forecast.costUSD * 100],
    [result.capacity.predicted, result.mass.predicted, result.cost.predicted], 'Warren forecast drift')
  const grams = result.mass.observed.value
  const limits = bridgeLimits({ grams: { lower: grams, upper: grams } })
  assert.equal(limits.grams.limit, brief.massExclusiveGrams)
  assert.equal(limits.usdCents.limit, brief.costExclusiveCents)
  assert.equal(result.cost.observed.status, 'unknown')
  return { result, limits }
}

function substitute(box, calibration, result) {
  const builds = replayBridgeHistory(box, B)
  assert.deepEqual(builds.map(row => row.event.id), ['build-B'])
  const asOf = builds[0].event.timestamp
  assert.equal(asOf, '2026-12-16T15:00:00Z')
  const { id, revision, recordedAt, validUntil } = calibration
  assert.deepEqual({ id, revision }, { id: 'fixture', revision: 1 })
  assert.ok(instant(recordedAt) <= instant(observedAt) && instant(observedAt) < instant(asOf) &&
    instant(asOf) < instant(validUntil), 'Calibration must cover A and the substitution')
  const fixture = { id, revision }
  const glue = { id: 'adhesive', revision: A.adhesive }
  const history = [
    { projectId: A.projectId, id: 'load', ...result.hold.load, dependencies: [glue, fixture] },
    { projectId: A.projectId, id: 'calibration', status: 'current', dependencies: [fixture], calibration }
  ]
  const change = { projectId: B.projectId, id: glue.id, revision: B.adhesive }
  const [load, retained] = invalidate(structuredClone(history), [change])
  assert.equal(load.status, 'stale')
  assert.deepEqual(retained, history[1])
  return { asOf, scope: B, load, retained }
}

export function replay(data = scenario()) {
  const { brief, risk, card } = data
  assert.ok(validateBridgeBrief(brief).readyForReview, 'Unpinned brief')
  for (const [key, value] of Object.entries(holdContract)) assert.equal(brief[key], value)
  const project = composeProject({ brief }, civil, education)
  const duties = preflightDuties({ design: 'designer', safety: 'safety', verification: 'verifier' },
    new Map([['designer', 'p1'], ['safety', 'p2'], ['verifier', 'p3']]))
  assert.deepEqual(card.contract, holdContract)
  const plan = reviewDraft(card)
  assert.equal(plan.draft, 'complete for review')
  assert.ok(instant(tradePin.timestamp) < instant(card.recordedAt) && instant(card.recordedAt) < instant(observedAt))
  assert.equal(risk.projectId, tradePin.projectId)
  assert.equal(risk.revision, 1)
  assert.equal(risk.scope.specimen, A.specimen)
  assert.equal(instant(risk.recordedAt), instant(tradePin.timestamp))
  assert.equal(risk.check.specimen, A.specimen)
  assert.equal(risk.control.modeId, risk.id)
  assert.equal(risk.control.checkId, risk.check.id)
  assert.equal(risk.mode, 'joint separation')
  assert.equal(risk.control.status, 'proposed')
  assert.deepEqual(risk.check.evidence, [])
  assert.equal(risk.check.status, 'open')
  return reopen(data, box => {
    const board = review(box)
    const { result, limits } = compare(box, board.trade, brief)
    return { project, duties, risk, plan, board, result, limits, replacement: substitute(box, data.calibration, result) }
  })
}

if (import.meta.main) {
  const usage = 'Usage: node demo/bridge.mjs'
  if (process.argv.length === 3 && ['--help', '-h'].includes(process.argv[2])) {
    console.log(usage)
    console.log('Replay the synthetic CR-003 stick bridge review. Compare the two glues and check which results still apply.')
    console.log('No physical test or authorization. Run without arguments to begin.')
    process.exit(0)
  }
  if (process.argv.length !== 2) {
    console.error(usage)
    process.exit(1)
  }
  const { board, risk, plan, result, limits, replacement } = replay()
  const { trade, finding, dissent, disposition, direction } = board
  const { decision, chosen, rejected } = trade
  console.log([
    'Synthetic CR-003 SQLite replay. A: ' + result.hold.load.reason + ' Ultimate capacity unknown.',
    decision.timestamp + ' ' + decision.projectId + '/' + decision.revision + ': ' + chosen +
      ' over ' + rejected + '. ' + decision.payload.rationale,
    'Assumptions: ' + decision.payload.assumptions.join('; '),
    risk.id + ' ' + risk.mode + ': ' + risk.scope.asBuilt + ' (hypothesis only). ' +
      risk.control.id + ' proposed; ' + risk.check.id + ' ' + risk.check.status + '.',
    'Finding: ' + finding.payload.text,
    'Dissent: ' + dissent.payload.text,
    'Student direction (' + disposition.payload.outcome + '): ' + direction.nextCheck,
    'Plan only: ' + plan.execution + '; authorization ' + plan.authorization + '.',
    'Warren forecast only: ' + result.capacity.predicted + ' g capacity, ' + result.mass.predicted +
      ' g mass, ' + result.cost.predicted + ' USD cents.',
    observedAt + ' ' + A.projectId + '/' + A.revision + ' A, glue-1, cured: ' +
      limits.grams.lower + ' g ' + limits.grams.status + '; materials cost ' + limits.usdCents.status + '.',
    replacement.asOf + ' B, glue-2: reliance on A load ' + replacement.load.status +
      '; fixture calibration ' + replacement.retained.status + ' (synthetic assumption).',
    'Next: student to reopen the joint check for B, request fresh supervised evidence, reweigh and recost.',
    'No physical run, authorization or release decision.'
  ].join('\n'))
}
