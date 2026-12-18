import { restoreRating } from './profile.mjs'

const valid = s => typeof s === 'string' && s && s.trim() === s

// Propose a maximum matching. Board admission remains a separate decision.
export function routeReviews(policy, candidates) {
  return match(policy, candidates, false)
}

export function explainReviews(policy, candidates) {
  try {
    return match(policy, candidates, true)
  } catch {
    // Filesystem and parse errors may include private paths or case text.
    return { synthetic: true, status: 'blocked', seats: [] }
  }
}

function match({ author, evaluation, minimumN, minimumAccuracy, disciplines }, candidates, explain) {
  if (![author, evaluation].every(valid) || !Number.isSafeInteger(minimumN) || minimumN < 1 ||
      !Number.isFinite(minimumAccuracy) || minimumAccuracy < 0 || minimumAccuracy > 1 ||
      !Array.isArray(disciplines) || !disciplines.length || !Array.from(disciplines).every(valid) ||
      !Array.isArray(candidates)) throw TypeError('Invalid routing policy')

  const exclusions = []
  const evidence = new Map()
  const choices = disciplines.map(discipline => {
    const options = []
    const counts = { author: 0, unrated: 0, sparse: 0, belowAccuracy: 0 }
    exclusions.push(counts)
    for (const { specialist, modelPin, path, digest } of candidates) {
      if (specialist === author) {
        counts.author++
        continue
      }
      const rating = restoreRating(path, digest, { specialist, modelPin, evaluation }, discipline)
      if (!rating) counts.unrated++
      else if (rating.n < minimumN) counts.sparse++
      else if (rating.accuracy < minimumAccuracy) counts.belowAccuracy++
      else {
        const reviewer = { specialist, modelPin, digest, n: rating.n, accuracy: rating.accuracy }
        options.push(reviewer)
        if (explain) evidence.set(reviewer, { correct: rating.correct, judged: rating.n,
          abstentions: rating.evidence.abstentions, accuracy: rating.accuracy })
      }
    }
    return options
  })

  const assigned = new Map()
  const seats = disciplines.map(discipline => ({ discipline, reviewer: null }))
  function fill(index, seen) {
    for (const reviewer of choices[index]) {
      const id = reviewer.specialist
      if (seen.has(id)) continue
      seen.add(id)
      if (assigned.has(id) && !fill(assigned.get(id), seen)) continue
      assigned.set(id, index)
      seats[index].reviewer = reviewer
      return true
    }
    return false
  }
  const unfilled = []
  for (const index of seats.keys()) if (!fill(index, new Set())) unfilled.push(index)
  if (!explain) return { synthetic: true, evaluation, seats, unfilled }

  return { synthetic: true, status: unfilled.length ? 'incomplete' : 'filled',
    minimumN, minimumAccuracy, seats: seats.map(({ discipline, reviewer }, i) => {
      const eligible = new Set(choices[i].map(option => option.specialist))
      const elsewhere = [...eligible].filter(id => assigned.has(id) && assigned.get(id) !== i)
      return { discipline, evidence: evidence.get(reviewer) ?? null,
        exclusions: exclusions[i], qualified: eligible.size, assignedElsewhere: elsewhere.length,
        reason: reviewer ? 'Qualified; matched to maximize coverage.' :
          eligible.size ? 'Qualified reviewers needed elsewhere.' : 'No qualified reviewer.',
        uncertainty: reviewer ? 'Observed sample only; future accuracy unknown.' :
          'No independent estimate for this seat.' }
    }) }
}
