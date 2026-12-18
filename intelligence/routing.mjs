import { restoreRating } from './profile.mjs'

const valid = s => typeof s === 'string' && s && s.trim() === s

// Propose a maximum matching. Board admission remains a separate decision.
export function routeReviews({ author, evaluation, minimumN, minimumAccuracy, disciplines }, candidates) {
  if (![author, evaluation].every(valid) || !Number.isSafeInteger(minimumN) || minimumN < 1 ||
      !Number.isFinite(minimumAccuracy) || minimumAccuracy < 0 || minimumAccuracy > 1 ||
      !Array.isArray(disciplines) || !disciplines.length || !Array.from(disciplines).every(valid) ||
      !Array.isArray(candidates)) throw TypeError('Invalid routing policy')

  const choices = disciplines.map(discipline => {
    const options = []
    for (const { specialist, modelPin, path, digest } of candidates) {
      if (specialist === author) continue
      const rating = restoreRating(path, digest, { specialist, modelPin, evaluation }, discipline)
      if (rating && rating.n >= minimumN && rating.accuracy >= minimumAccuracy)
        options.push({ specialist, modelPin, digest, n: rating.n, accuracy: rating.accuracy })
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
  return { synthetic: true, evaluation, seats, unfilled }
}
