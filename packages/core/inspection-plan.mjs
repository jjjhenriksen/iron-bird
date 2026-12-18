import { validateEnvelope } from './index.mjs'
import { verificationMatrix } from './verification-matrix.mjs'

const named = value => typeof value === 'string' && value.trim().length > 0

// The caller supplies the complete critical set, independently of the assignments.
export function inspectionPlan(design, critical, assignments) {
  const matrix = verificationMatrix(design, critical, [])
  if (!Array.isArray(assignments)) throw TypeError('Expected inspection assignments')
  const ids = new Set(matrix.rows.map(row => row.id))
  const byId = new Map()
  for (const entry of assignments) {
    const { requirement, design: target } = entry
    validateEnvelope(requirement)
    validateEnvelope(target)
    if (target.projectId !== design.projectId || target.id !== design.id ||
        requirement.projectId !== design.projectId || !ids.has(requirement.id) ||
        byId.has(requirement.id)) throw TypeError('Unknown or duplicate inspection assignment')
    byId.set(requirement.id, entry)
  }

  const rows = matrix.rows.map(({ id, revision, method }) => {
    const entry = byId.get(id)
    const gaps = []
    if (!entry) gaps.push('missing assignment')
    else {
      if (entry.design.revision !== design.revision) gaps.push('design revision')
      if (entry.requirement.revision !== revision) gaps.push('characteristic revision')
      if (entry.method !== method) gaps.push('method')
      if (!named(entry.instrument)) gaps.push('instrument')
      if (!named(entry.samplingRule)) gaps.push('sampling rule')
    }
    const pin = { id, revision, method }
    return gaps.length ? { ...pin, status: 'uncovered', gaps }
      : { ...pin, status: 'planned', instrument: entry.instrument, samplingRule: entry.samplingRule }
  })
  return { ...matrix, rows, uncovered: rows.filter(row => row.status === 'uncovered').map(row => row.id) }
}
