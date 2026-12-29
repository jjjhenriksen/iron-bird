import { recordFlight, reopenFlight } from './flight-record.mjs'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import { createCheckride } from '../packages/checkride/index.mjs'
import { flightContract, verifyFlight, invalidate } from '../packages/proof/index.mjs'

const projectId = 'synthetic-flight'
const local = stamp => Date.parse(stamp.slice(0, 16) + 'Z')
const date = stamp => Date.parse(stamp.slice(0, 10))

function run(contract, instant) {
  return verifyFlight(contract, { authorized: true, runner({ departure, arrival }) {
    return {
      minutes: (instant(arrival) - instant(departure)) / 60000,
      days: (date(arrival) - date(departure)) / 86400000
    }
  } })
}

function choices(lines, stopped) {
  const input = lines[Symbol.asyncIterator]()
  return async function choose(command, action) {
    while (true) {
      console.log('Type "' + command + '" to ' + action + ', or "stop".')
      const { value, done } = await input.next()
      if (done || value.trim() === 'stop') {
        console.log(stopped)
        return false
      }
      if (value.trim() === command) return true
      console.log('No change. Choose the current step or stop.')
    }
  }
}

async function challenge(lines, path) {
  const required = ['method', 'scope']
  const board = createCheckride({
    schemaVersion: 1, projectId, revision: 1, id: 'CR-001',
    scope: 'local dates and elapsed time',
    injected: [{ id: 'label', text: 'Remove +1 day' }],
    reviewers: required.map(id => ({ id, kind: 'agent' }))
  }, { required, minimum: 2 })
  for (const seat of board.sessions)
    board.seal(seat.sessionId, seat.reviewerId === 'method'
      ? [{ id: 'duration', text: 'Elapsed time ignores offsets.' }] : [])

  console.log('CR-001 r1 | Synthetic Checkride • simulated reviewers, no identity checks')
  for (const { payload } of board.reveal())
    console.log(payload.injected ? 'Injected finding:' : 'Finding:', payload.text)
  const before = run(flightContract(projectId, 1), local)
  const [a, b] = before.cases
  const reason = a.departure + ' → ' + a.arrival + ' crosses a local date.'
  console.log('A:', reason)
  const choose = choices(lines, 'Stopped. r2 rerun: Not run.')
  if (!await choose('challenge', 'dispute removal using A’s local dates')) return
  board.challenge('label', 'student', reason)
  board.beginVerification()
  if (!a.labelMatches || !b.labelMatches || a.actual.days !== 1 || b.actual.days !== 0 ||
      before.status !== 'failed' || a.actual.minutes === b.actual.minutes)
    throw Error('Unexpected r1 evidence; inspect the synthetic fixture before proceeding.')
  const dates = board.evidence('label', 'proof', 'Local calendar comparison', before)
  board.verify('label', 'verifier', 'overturned', 'Keep +1 day for A; B is same day.', [dates])
  board.dissent('label', 'scope', 'UTC dates coincide; keep the local-date rule explicit.')
  const elapsed = board.evidence('duration', 'proof', before.reason, before)
  board.verify('duration', 'verifier', 'upheld',
    'Same instants, different durations: A/B ' + a.actual.minutes + '/' + b.actual.minutes + ' minutes.', [elapsed])
  const report = board.report()
  const record = path && recordFlight(path, report)
  for (const { type, payload } of report.events)
    if (['challenge', 'disposition', 'dissent'].includes(type))
      console.log('r1', type, payload.outcome ?? '', payload.text)

  const decision = report.events.findLast(e =>
    e.type === 'disposition' && e.payload.findingId === 'duration')
  if (decision?.payload.outcome !== 'upheld' || decision.revision !== before.contract.revision)
    throw Error('Expected a current upheld duration finding')
  const direction = 'fix duration r' + decision.revision + ' ' + decision.id
  if (!await choose(direction, 'direct the simulated author to correct elapsed time only'))
    return record?.save()
  const corrected = flightContract(projectId, 2)
  record?.direct(corrected, decision.id, decision.revision)
  const [old] = invalidate([before], corrected.dependencies)
  console.log('Direction: fix duration, retain local dates. r1 evidence:', old.status, '| r2: Not run.')
  if (!await choose('rerun', 'check both cases on r2')) return record?.save()
  const after = record ? record.measure(corrected) : run(corrected, Date.parse)
  record?.save()
  console.log('r2 Proof:', after.status, after.reason)
  for (const row of after.cases)
    console.log(row.id, row.actual.minutes, 'minutes | local day offset:', row.actual.days)
  console.log('Inspect the evidence. No merge performed.')
}

async function measurement(lines) {
  const { counterfactualDemo } = await import('../packages/proof/counterfactual.mjs')
  const { openBlackBox, memoryProvider } = await import('../packages/black-box/index.mjs')
  const projectId = 'synthetic-bench'
  const findingId = 'bore'
  const required = ['method', 'scope']
  const board = createCheckride({ schemaVersion: 1, projectId, revision: 1,
    id: 'CR-002', scope: 'S1 bore, drawing B',
    reviewers: required.map(id => ({ id, kind: 'agent' }))
  }, { required, minimum: 2 })
  for (const seat of board.sessions)
    board.seal(seat.sessionId, seat.reviewerId === 'method'
      ? [{ id: findingId, text: 'The repeat reading supports accepting the S1 bore under drawing B.' }] : [])

  const choose = choices(lines, 'Stopped. Remaining checks: Not run.')
  console.log('Synthetic Checkride | simulated reviewers | sealed reports:', board.sessions.length)
  if (!await choose('reveal', 'show the sealed review')) return
  const [finding] = board.reveal()
  const dissent = 'The first interval crosses the limit. A quote alone cannot replace the repeat reading.'
  console.log('CR-002 r1 finding:', finding.payload.text)
  console.log('CR-002 r1 dissent:', dissent)
  const question = 'Does acceptance survive without the repeat measurement?'
  console.log(question)
  if (!await choose('challenge', 'test the dependence on that reading')) return
  board.challenge(findingId, 'student', question)
  board.beginVerification()

  using dir = mkdtempDisposableSync(join(tmpdir(), 'ib-challenge-'))
  const path = join(dir.path, 'history.sqlite')
  const snapshots = []
  const history = []
  let control
  for (const stage of ['original', 'removed', 'restored']) {
    if (stage !== 'original') {
      const action = stage === 'removed' ? 'remove' : 'restore'
      if (!await choose(action, action + ' the active citation, keeping the history')) return
      console.log('Requested:', action, '| Proof: Not run.')
      if (!await choose('rerun', 'evaluate the revised evidence')) return
    }
    const { dependent, unaffected } = counterfactualDemo()[stage]
    control ??= unaffected
    assert.deepEqual(unaffected, control)
    assert.equal(control.evaluated, 'inconclusive')
    assert.equal(control.decisionSupported, false)
    const missing = stage === 'removed'
    assert.equal(dependent.evaluated, missing ? 'blocked' : 'accepted')
    assert.equal(dependent.decisionSupported, !missing)
    if (missing) {
      assert.equal(dependent.observation, null)
      assert.equal(dependent.interval, null)
    } else {
      assert.equal(dependent.sourceMatched, true)
      if (stage === 'restored') assert.deepEqual(dependent, snapshots[0].record.dependent)
    }
    const outcome = missing ? 'blocked' : 'upheld'
    const start = history.length
    const record = { ...dependent.observation, dependent }
    if (stage === 'original') {
      const id = board.evidence(findingId, 'proof', dependent.reason, record)
      board.verify(findingId, 'verifier', outcome, dependent.reason, [id])
      board.dissent(findingId, 'scope', dissent)
      history.push(...board.report().events)
    } else {
      const event = (type, data) => ({ schemaVersion: 1, projectId, revision: 1,
        id: stage + '-' + type, type, actor: 'proof', source: 'synthetic rerun',
        timestamp: new Date().toISOString(), payload: { findingId, text: dependent.reason, ...data } })
      if (!missing) history.push(event('evidence', { record }))
      history.push(event('disposition', { outcome, evidenceIds: missing ? [] : [stage + '-evidence'] }))
    }
    const box = openBlackBox({ path })
    try {
      for (const event of history.slice(start)) box.append(event)
      snapshots.push({ stage, outcome, record, json: box.exportJSON(projectId), count: history.length })
    } finally { box.close() }

    const reopened = openBlackBox({ path })
    try { assert.deepEqual(reopened.replay(projectId), history) }
    finally { reopened.close() }
    console.log(stage, 'Proof:', dependent.evaluated, missing ? 'no reading' : dependent.interval.join('–') + ' mm', dependent.reason)
    console.log('Control S1/B:', control.interval.join('–'), 'mm |', control.evaluated, '| acceptance unsupported')
    for (const saved of snapshots) {
      const replay = openBlackBox({ provider: memoryProvider() })
      try {
        replay.importJSON(saved.json)
        assert.deepEqual(replay.replay(projectId), history.slice(0, saved.count))
        const trace = replay.trace(projectId, findingId)
        assert.equal(trace.disposition.payload.outcome, saved.outcome)
        if (saved.stage === 'restored')
          assert.deepEqual(trace.disposition.payload.evidenceIds, ['restored-evidence'])
        assert.deepEqual(trace.evidence.map(e => e.payload.record),
          saved.outcome === 'blocked' ? [] : [saved.record])
        console.log('Black Box replay:', saved.stage, trace.disposition.payload.outcome,
          '| active citations:', trace.evidence.length, '| events:', saved.count)
      } finally { replay.close() }
    }
  }
  console.log('Restored the citation, not a new measurement. Compare the three histories.')
}

const args = process.argv.slice(2)
const [mode, file, pin] = args
const usage = 'Usage: node demo/challenge.mjs [--measurement | --record NEW_FILE | --reopen FILE SHA256]'
const pathArgument = file && !file.startsWith('-')
if (args.length === 1 && ['--help', '-h'].includes(mode)) {
  console.log(usage)
  console.log('Synthetic review only. Run without arguments for the flight challenge. Type stop to leave a prompt.')
  console.log('  --measurement         Dispute a bore measurement and replay its evidence.')
  console.log('  --record NEW_FILE     Save the flight history after a challenge. Keep the printed SHA256 separately.')
  console.log('  --reopen FILE SHA256  Check the saved history against that pin without starting a new review.')
  console.log('For filenames starting with a dash, use a path such as ./-history.json.')
} else if (mode === '--reopen' && args.length === 3 && pathArgument && pin && !pin.startsWith('-')) {
  try { reopenFlight(file, pin) }
  catch (error) { blocked(error) }
} else if (!args.length || (mode === '--measurement' && args.length === 1) ||
    (mode === '--record' && args.length === 2 && pathArgument)) {
  const lines = createInterface({ input: process.stdin, output: process.stdout, crlfDelay: Infinity })
  try {
    if (mode === '--measurement') await measurement(lines)
    else await challenge(lines, file)
  } catch (error) { blocked(error) }
  finally { lines.close() }
} else blocked(Error(usage))

function blocked(error) {
  console.error('Challenge blocked:', error.message)
  process.exitCode = 1
}
