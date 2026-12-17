export function requireThat(ok, reason) {
  if (!ok) throw new TypeError(reason)
}

export function nonblank(value) {
  requireThat(typeof value === 'string' && value.trim() && value.isWellFormed() && !value.includes(String.fromCharCode(0)), 'nonblank text required')
  return value
}

export function admit(reviewers, { required, minimum = 2 }) {
  requireThat(Array.isArray(required) && Array.isArray(reviewers), 'board and protected roster required')
  requireThat(Number.isSafeInteger(minimum) && minimum >= 2, 'invalid minimum')
  const ids = new Set()
  for (const { id, kind } of reviewers) {
    requireThat(kind === 'agent', 'agents only')
    requireThat(!ids.has(nonblank(id)), 'duplicate reviewer')
    ids.add(id)
  }
  for (const id of required) requireThat(ids.has(id), 'missing specialist')
  requireThat(ids.size >= minimum, 'below instructor minimum')
  return ids
}

export function triggers({ manual, pr, milestone, change = 0, studentFlag }, threshold) {
  requireThat(Number.isFinite(threshold) && threshold > 0 && Number.isFinite(change) && change >= 0,
    'invalid change or threshold')
  const signals = { manual, pr, milestone, threshold: change >= threshold, studentFlag }
  const reasons = Object.keys(signals).filter(key => signals[key] === true)
  return { reasons, depth: !reasons.length ? 'none' : milestone || change >= threshold ? 'deep' : 'standard' }
}

// No implementation or merge capability is exposed by the package.
export function allowed(role, action) {
  return (role === 'reviewer' && action === 'recommend') ||
    (role === 'student' && ['directImplementation', 'mergePersonally'].includes(action)) ||
    (role === 'implementer' && action === 'implement')
}
