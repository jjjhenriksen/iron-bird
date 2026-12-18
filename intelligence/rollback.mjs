import { drift } from './drift.mjs'
import { approvedProfile } from './promotion.mjs'
import { restoreRating } from './profile.mjs'

// The host supplies ordered approvals and pinned observations, not a verdict.
export function reviewerLane(active, previous, { critical, minimum }) {
  const { specialist, modelPin, discipline, evaluation } = active.stage
  const scope = { specialist, modelPin, discipline, evaluation }
  const criteria = active.review.criteriaHash
  function qualify({ stage, report, review, signatures }) {
    const pin = approvedProfile(stage, report, review, signatures)
    if (!pin || pin.criteriaHash !== criteria || stage.specialist !== specialist ||
        stage.discipline !== discipline || stage.evaluation !== evaluation) return null
    const rating = restoreRating(stage.path, pin.digest, stage, discipline)
    const good = new Set(rating.evidence.buckets.flatMap(bin =>
      bin.cases.filter(c => c.outcome === 'correct').map(c => c.id)))
    if (rating.n < minimum || !cases.every(id => good.has(id))) return null
    return Object.freeze({ specialist, modelPin: stage.modelPin, digest: pin.digest })
  }
  if (!Number.isSafeInteger(minimum) || minimum < 2 || !Array.isArray(critical) ||
      !critical.length || new Set(critical).size !== critical.length)
    throw TypeError('Invalid rollback policy')
  const cases = Array.from(critical)
  const original = qualify(active)
  if (!original || !cases.every(id => typeof id === 'string' && id.trim()))
    throw Error('Unqualified starting profile')
  const predecessor = previous?.review?.candidateHash
  let next = original
  return {
    assign: () => next,
    evaluate(before, after) {
      if (next !== original) throw Error('Lane already stopped or reverted')
      next = null
      const result = drift(scope, discipline, before, after, cases, minimum)
      if (result.status === 'no critical regression') next = original
      if (result.status === 'critical regression' && previous &&
          previous.review?.candidateHash === predecessor && previous.stage?.modelPin !== modelPin) {
        try {
          next = qualify(previous)
        } catch {
          return { status: 'paused', result, reason: 'unverifiable predecessor' }
        }
      }
      return { status: !next ? 'paused' : next === original ? 'unchanged' : 'reverted', result }
    }
  }
}
