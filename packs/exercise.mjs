import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { compose } from './index.mjs'

const load = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
const header = {schemaVersion: 1, projectId: 'demo', id: 'lesson', revision: 1}
const lesson = compose(header, [load('software.json'), load('bench.json'), load('external.json')])

// Pin the flat JSON inputs, not whitespace or key order. The external
// example is displayed only; neither calculation depends on it.
function requireSnapshot(pack, expected) {
  const canonical = JSON.stringify(pack, Object.keys(pack).sort())
  if (createHash('sha256').update(canonical).digest('hex') !== expected)
    throw new Error('Stale exercise: restore the original software and bench packs')
}
requireSnapshot(lesson.packs[0], '02bc85839d634fbd2ed48f931da556e36912da01b4446af90275ab7f6eff7c63')
requireSnapshot(lesson.packs[1], 'ebe61cb3f5ea51c862b6291a3b7e6a801fb53b111762c4530b732d4592184ceb')

// Fixed synthetic samples, not execution of a student's implementation.
function flight(id, departure, arrival, observed) {
  const localDate = s => Date.parse(s.slice(0, 10))
  const minutes = (Date.parse(arrival) - Date.parse(departure)) / 60000
  const days = (localDate(arrival) - localDate(departure)) / 86400000
  return { ...header, id, departure, arrival, observed, minutes, days,
    duration: observed === minutes ? 'matched' : 'failed' }
}

// Integer hundredths keep inclusive tolerance boundaries exact.
export function inspect(reading, uncertainty) {
  if (![reading, uncertainty].every(Number.isSafeInteger) || uncertainty < 0)
    throw new TypeError('Expected integer hundredths and nonnegative uncertainty')
  const low = reading - uncertainty
  const high = reading + uncertainty
  const status = low >= 995 && high <= 1005 ? 'accepted'
    : high < 995 || low > 1005 ? 'rejected' : 'inconclusive'
  return { interval: [low / 100, high / 100], status }
}

const specimen = { ...header, specimenId: 'S1', designRevision: 'B', asBuilt: 'machined to B',
  conditions: '20 °C', unit: 'mm', method: 'synthetic micrometer, expanded uncertainty' }

export const report = {
  ...lesson, author: 'training lab', source: 'synthetic desk exercises',
  recordedAt: '2026-12-16T12:00:00Z',
  software: [
    flight('A', '2027-03-14T23:30-07:00', '2027-03-15T06:15-04:00', 405),
    flight('B', '2027-03-15T06:30Z', '2027-03-15T10:15Z', 225)
  ],
  bench: [
    { ...specimen, id: 'first', reading: 10.04, uncertainty: 0.03, ...inspect(1004, 3) },
    { ...specimen, id: 'repeat', reading: 10.03, uncertainty: 0.01, ...inspect(1003, 1) },
    { ...header, id: 'new', specimenId: 'S2', designRevision: 'C', status: 'blocked',
      reason: 'Request new configuration, limits and physical measurement; S1 cannot transfer.' }
  ]
}

const ids = new Set([report.id])
for (const item of [...report.packs, ...report.software, ...report.bench]) {
  if (ids.has(item.id)) throw new TypeError('Duplicate report ID')
  ids.add(item.id)
}

if (import.meta.main) console.log(JSON.stringify(report, null, 2))
