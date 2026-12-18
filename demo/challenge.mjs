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

async function challenge(lines) {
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
  const input = lines[Symbol.asyncIterator]()
  async function choose(command, action) {
    while (true) {
      console.log('Type "' + command + '" to ' + action + ', or "stop".')
      const { value, done } = await input.next()
      if (done || value.trim() === 'stop') {
        console.log('Stopped. r2 rerun: Not run.')
        return false
      }
      if (value.trim() === command) return true
      console.log('No change. Choose the current step or stop.')
    }
  }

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
  for (const { type, payload } of board.report().events)
    if (['challenge', 'disposition', 'dissent'].includes(type))
      console.log('r1', type, payload.outcome ?? '', payload.text)

  if (!await choose('fix duration', 'direct the simulated author to use offsets only for elapsed time')) return
  const corrected = flightContract(projectId, 2)
  const [old] = invalidate([before], corrected.dependencies)
  console.log('Direction: fix duration, retain local dates. r1 evidence:', old.status, '| r2: Not run.')
  if (!await choose('rerun', 'check both cases on r2')) return
  const after = run(corrected, Date.parse)
  console.log('r2 Proof:', after.status, after.reason)
  for (const row of after.cases)
    console.log(row.id, row.actual.minutes, 'minutes | local day offset:', row.actual.days)
  console.log('Inspect the evidence. No merge performed.')
}

const lines = createInterface({ input: process.stdin, output: process.stdout, crlfDelay: Infinity })
try {
  await challenge(lines)
} finally {
  lines.close()
}
