import { restoreRating } from './profile.mjs'

// Both windows use one externally pinned case manifest and scoring policy.
export function drift(identity, discipline, before, after, critical, minimum) {
  const valid = s => typeof s === 'string' && s && s.trim() === s
  if (!valid(discipline) || !Number.isSafeInteger(minimum) || minimum < 2 ||
      !Array.isArray(critical) || !critical.length || !Array.from(critical).every(valid) ||
      new Set(critical).size !== critical.length) throw TypeError('Invalid drift policy')
  if (!valid(before.window) || !valid(after.window) || before.window === after.window ||
      before.path === after.path) throw TypeError('Expected separate evaluation windows')

  function cases({ path, digest }) {
    const rating = restoreRating(path, digest, identity, discipline)
    return new Map((rating?.evidence.buckets ?? []).flatMap(bin =>
      bin.cases.map(({ id, outcome }) => [id, outcome])))
  }
  const baseline = cases(before)
  const current = cases(after)
  const matched = [...baseline.keys()].filter(id => current.has(id))
  const missing = critical.filter(id => !baseline.has(id) || !current.has(id))
  const losses = matched.filter(id => baseline.get(id) === 'correct' && current.get(id) === 'wrong')
  const regressions = losses.filter(id => critical.includes(id))
  const status = matched.length < minimum || missing.length ? 'inconclusive' :
    regressions.length ? 'critical regression' : 'no critical regression'
  return { synthetic: true, specialist: identity.specialist, modelPin: identity.modelPin,
    evaluation: identity.evaluation, discipline, windows: [before.window, after.window],
    minimum, matched, missing, losses, regressions, status }
}
