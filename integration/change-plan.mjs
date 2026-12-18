import { diffConfiguration } from '../packages/core/configuration-diff.mjs'
import { triggers } from '../packages/checkride/policy.mjs'

// One offline planner per trusted design history and protected policy.
// The caller confirms an ordered pair of exact pins, not a supplied count.
// Duplicate suppression lasts only for this instance. No dispatch authority.
export function changePlanner(designs, threshold) {
  const seen = new Set()
  return function preview({ confirmed, baseline, candidate }) {
    if (confirmed !== true) return null
    const diff = diffConfiguration(designs, baseline, candidate)
    if (diff.baseline.projectId !== diff.candidate.projectId)
      throw TypeError('Expected one project')
    const change = diff.changes.length
    const plan = triggers({ change }, threshold)
    if (plan.depth === 'none') return null
    const key = JSON.stringify([diff.baseline, diff.candidate])
    if (seen.has(key)) return null
    seen.add(key)
    return { ...diff, ...plan, change, threshold, unit: 'components', status: 'Not run' }
  }
}
