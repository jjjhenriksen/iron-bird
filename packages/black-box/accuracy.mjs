// One externally adjudicated outcome per assigned case. Missing results
// and host failures are not abstentions. Null preserves undefined in JSON.
export function scoreAttempts(outcomes) {
  if (!Array.isArray(outcomes) || !outcomes.length) throw new TypeError('Expected assigned cases')
  let correct = 0
  let wrong = 0
  for (const outcome of outcomes) {
    if (outcome === 'correct') correct++
    else if (outcome === 'wrong') wrong++
    else if (outcome !== 'abstain') throw new TypeError('Unknown case outcome')
  }
  const attempted = correct + wrong
  const total = outcomes.length
  return { total, attempted, correct, wrong, abstained: total - attempted,
    coverage: attempted / total, attemptedAccuracy: attempted ? correct / attempted : null }
}
