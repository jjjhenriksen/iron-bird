import { createHash } from 'node:crypto'
import { normalized } from './overlap.mjs'
import { scoreAttempts } from './accuracy.mjs'

function label(s) {
  if (typeof s !== 'string' || !s || s.trim() !== s || !s.isWellFormed()) throw new TypeError('Invalid ID or revision')
  return s
}

// Pin the full assignment before scoring, including the overlap disposition.
export function freezeCases(tuning, cases) {
  if (!Array.isArray(tuning) || !Array.isArray(cases) || !cases.length) throw new TypeError('Expected case arrays')
  const trained = new Set(Array.from(tuning, normalized))
  const trainingIds = new Set(tuning.filter(r => r.id !== undefined).map(r => label(r.id)))
  const roster = new Map()
  const seen = new Set()
  for (const row of cases) {
    const id = label(row.id)
    const key = normalized(row)
    if (roster.has(id) || seen.has(key)) throw new TypeError('Duplicate case')
    seen.add(key)
    roster.set(id, { content:row.content, excluded:trainingIds.has(id) || trained.has(key) })
  }
  const pin = createHash('sha256').update(JSON.stringify([...roster])).digest('hex')

  function index(run) {
    if (run.pin !== pin || !Array.isArray(run.results)) throw new TypeError('Expected pinned results')
    const lookup = new Map()
    for (const { id, outcome } of run.results) {
      if (!roster.has(id) || lookup.has(id)) throw new TypeError('Unknown or repeated result')
      scoreAttempts([outcome])
      lookup.set(id, outcome)
    }
    return lookup
  }

  function compare(baseline, candidate) {
    const before = index(baseline)
    const after = index(candidate)
    const excluded = [], missing = [], pairs = [], regressions = []
    for (const [id, row] of roster) {
      if (row.excluded) excluded.push(id)
      else if (!before.has(id) || !after.has(id)) {
        missing.push({ id, baselineMissing:!before.has(id), candidateMissing:!after.has(id) })
      } else {
        const pair = { id, baseline:before.get(id), candidate:after.get(id) }
        pairs.push(pair)
        if (pair.baseline === 'correct' && pair.candidate !== 'correct') regressions.push(id)
      }
    }
    const summary = (revision, side) => ({
      revision:label(revision), scores:pairs.length ? scoreAttempts(pairs.map(p => p[side])) : null
    })
    return { pin, assigned:roster.size, excluded, missing, paired:pairs.length,
      complete:pairs.length > 0 && !missing.length, pairs, regressions,
      baseline:summary(baseline.revision,'baseline'), candidate:summary(candidate.revision,'candidate') }
  }
  return Object.freeze({ pin, compare })
}
