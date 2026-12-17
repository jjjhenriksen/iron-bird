import { isDeepStrictEqual } from 'node:util'
import { envelope, invalidate, result } from './records.mjs'

export function flightContract(projectId, revision) {
  return {
    ...envelope(projectId, 'CR-001', revision),
    dependencies: [{ id: 'flight-implementation', revision }],
    rule: 'Elapsed minutes compare instants; day labels compare supplied local calendar dates.',
    cases: [
      { id: 'A', departure: '2027-03-14T23:30-07:00', arrival: '2027-03-15T06:15-04:00',
        expected: { minutes: 225, days: 1 } },
      { id: 'B', departure: '2027-03-15T06:30Z', arrival: '2027-03-15T10:15Z',
        expected: { minutes: 225, days: 0 } }
    ]
  }
}

export function verifyFlight(input, { authorized, runner } = {}) {
  const contract = flightContract(input.projectId, input.revision)
  if (!isDeepStrictEqual(input, contract)) throw new TypeError('Unexpected CR-001 criteria')
  if (authorized !== true || typeof runner !== 'function') {
    return result(contract, 'blocked', 'Requires an explicitly authorized synchronous flight runner.')
  }
  const cases = []
  for (const { expected, ...test } of contract.cases) {
    try {
      const output = runner({ ...test, revision: contract.revision })
      if (output instanceof Promise) {
        output.catch(() => {})
        throw new TypeError('Asynchronous runner')
      }
      const { minutes, days } = output
      if (!Number.isFinite(minutes) || !Number.isSafeInteger(days)) throw new TypeError('Invalid output')
      cases.push({ ...test, expected, actual: { minutes, days },
        durationMatches: minutes === expected.minutes, labelMatches: days === expected.days })
    } catch {
      return result(contract, 'blocked', 'Runner failed or returned invalid data for ' + test.id, { cases })
    }
  }
  const failures = cases.flatMap(c => [
    ...(!c.durationMatches ? [c.id + ' elapsed minutes'] : []),
    ...(!c.labelMatches ? [c.id + ' local date label'] : [])
  ])
  return result(contract, failures.length ? 'failed' : 'passed',
    failures.length ? 'Mismatch: ' + failures.join(', ') : contract.rule, { cases })
}

// Synthetic implementations, not the oracle or evidence of an external run.
export function flightDemo(projectId = 'synthetic-flight') {
  const local = stamp => Date.parse(stamp.slice(0, 16) + 'Z')
  const date = stamp => Date.parse(stamp.slice(0, 10))
  function runner({ departure, arrival, revision }) {
    const instant = revision === 1 ? local : Date.parse
    return {
      minutes: (instant(arrival) - instant(departure)) / 60000,
      days: (date(arrival) - date(departure)) / 86400000
    }
  }
  const before = verifyFlight(flightContract(projectId, 1), { authorized: true, runner })
  const corrected = flightContract(projectId, 2)
  const [stale] = invalidate([before], corrected.dependencies)
  const after = verifyFlight(corrected, { authorized: true, runner })
  return { before, stale, after, blocked: verifyFlight(corrected) }
}
