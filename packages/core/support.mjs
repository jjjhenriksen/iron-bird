import { validateEnvelope } from './index.mjs'

// The caller establishes sufficiency for each path. This is a view of
// supplied evidence, not a decision or proof of independence.
export function explainSupport(claim, paths) {
  validateEnvelope(claim)
  if (!Array.isArray(paths)) throw TypeError('Expected support paths')
  const seen = new Set([claim.id])
  const remaining = []
  const withdrawn = []
  const contradictions = []
  for (const path of paths) {
    validateEnvelope(path)
    if (path.projectId !== claim.projectId || path.claimId !== claim.id ||
        path.claimRevision !== claim.revision || seen.has(path.id)) {
      throw TypeError('Ambiguous or unrelated path')
    }
    seen.add(path.id)
    const pin = { id:path.id, revision:path.revision }
    if (path.status === 'sufficient') remaining.push(pin)
    else if (path.status === 'withdrawn') withdrawn.push(pin)
    else if (path.status === 'contradicted') contradictions.push(pin)
    else throw TypeError('Unknown support state')
  }
  const status = contradictions.length ? 'disputed' : remaining.length ? 'supported' : 'unsupported'
  return { claimId:claim.id, projectId:claim.projectId, claimRevision:claim.revision,
    status, remaining, withdrawn, contradictions }
}
