import { simulatePromotion } from '../packages/black-box/evidence.mjs'
import { restoreRating } from './profile.mjs'

// Host supplies the stage, review pins and directory independently of the report.
export function profileCandidate({ specialist, modelPin, evaluation, discipline }) {
  if (![specialist, modelPin, evaluation, discipline].every(
    s => typeof s === 'string' && s && s.trim() === s)) throw TypeError('Invalid candidate')
  return JSON.stringify(['profile/v1', specialist, modelPin, evaluation, discipline])
}

export function approvedProfile(stage, report, review, signatures) {
  const candidateId = profileCandidate(stage)
  if (candidateId !== review.candidateId || !simulatePromotion(report, review, signatures))
    return null
  const rating = restoreRating(stage.path, review.candidateHash, stage, stage.discipline)
  if (!rating) return null
  return Object.freeze({ synthetic: true, candidateId, digest: review.candidateHash,
    runId: review.runId, criteriaHash: review.criteriaHash })
}
