import { verify } from 'node:crypto'
import { eligibleForPromotion } from './promotion.mjs'

const id = value => typeof value === 'string' && value.trim() === value && value.length > 0
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

// Trusted review pins, identity directory and public key come from outside the report.
// Reconstruct the only acceptable signed message rather than trusting receipt fields.
export function simulatePromotion(report, review, signatures) {
  if (!eligibleForPromotion(report) || !review || !(signatures instanceof Map)) return false
  const { candidateId, candidateHash, criteriaHash, runId, principals, publicKey } = review
  if (candidateId !== report.candidateId || !id(runId) || !digest(candidateHash) ||
      !digest(criteriaHash) || !(principals instanceof Map) ||
      publicKey?.type !== 'public' || publicKey.asymmetricKeyType !== 'ed25519') return false

  const stages = []
  for (const { stage, actor, evidenceId } of report.stages) {
    const principal = principals.get(actor)
    const signature = signatures.get(evidenceId)
    if (!id(principal) || !id(evidenceId) || !Buffer.isBuffer(signature)) return false
    const message = JSON.stringify(['iron-bird/checklist/v1', runId, candidateId,
      candidateHash, criteriaHash, stage, principal, evidenceId, true])
    if (!verify(null, Buffer.from(message), publicKey, signature)) return false
    stages.push({ stage, actor:principal, evidenceId, passed:true })
  }
  return eligibleForPromotion({ ...report, stages })
}
