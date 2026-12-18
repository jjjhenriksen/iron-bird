import { validateEnvelope } from './index.mjs'

function label(value) {
  if (typeof value !== 'string' || !value.trim()) throw TypeError('Missing method or requirement')
}

// One project and design snapshot. Evidence revision identifies the evidence itself.
export function verificationMatrix(design, requirements, evidence) {
  validateEnvelope(design)
  if (!Array.isArray(requirements) || !requirements.length || !Array.isArray(evidence))
    throw TypeError('Expected requirements and evidence arrays')
  const seen = new Set()
  for (const item of evidence) {
    validateEnvelope(item)
    validateEnvelope(item.requirement)
    validateEnvelope(item.design)
    label(item.method)
    if (item.projectId !== design.projectId || item.design.projectId !== item.projectId ||
        item.requirement.projectId !== item.projectId || seen.has(item.id) ||
        !['pass', 'fail', 'inconclusive', 'blocked'].includes(item.outcome))
      throw TypeError('Invalid evidence snapshot')
    seen.add(item.id)
  }

  const planned = new Set()
  const rows = []
  for (const requirement of requirements) {
    validateEnvelope(requirement)
    const { projectId, id, revision, method } = requirement
    label(method)
    if (projectId !== design.projectId || planned.has(id)) throw TypeError('Invalid requirement snapshot')
    planned.add(id)
    const current = []
    const stale = []
    for (const item of evidence) {
      if (item.requirement.id !== id || item.design.id !== design.id || item.method !== method) continue
      const exact = item.requirement.revision === revision && item.design.revision === design.revision
      const bucket = exact ? current : stale
      bucket.push({ id: item.id, revision: item.revision, outcome: item.outcome,
        requirementRevision: item.requirement.revision, designRevision: item.design.revision })
    }
    let status = stale.length ? 'stale' : 'untested'
    if (current.length) status = current.every(item => item.outcome === 'pass') ? 'verified' : 'unresolved'
    rows.push({ id, revision, method, current, stale, status })
  }
  return { projectId: design.projectId, designId: design.id, designRevision: design.revision, rows }
}
