const label = value => typeof value === 'string' && value.trim() !== ''

// One ordered, sanitized retry history per planned test and revision.
export function assessRetries({ id, attempts, quarantine }, now = Date.now()) {
  if (!label(id) || !Array.isArray(attempts) || !Number.isSafeInteger(now))
    throw TypeError('Invalid retry history or clock')
  let firstFailure = null
  let passed = false
  for (const [index, attempt] of attempts.entries()) {
    if (attempt?.status === 'passed') passed = true
    else if (attempt?.status === 'failing' && label(attempt.evidence))
      firstFailure ??= { attempt: index + 1, evidence: attempt.evidence }
    else throw TypeError('Expected pass or failure with evidence')
  }

  const intermittent = passed && firstFailure !== null
  let exemption = 'none'
  if (quarantine !== undefined) {
    if (quarantine?.id !== id || !label(quarantine.owner) ||
        !Number.isSafeInteger(quarantine.expiresAt))
      throw TypeError('Quarantine requires matching id, owner and expiry')
    exemption = now >= quarantine.expiresAt ? 'expired' : 'active'
  }
  let status = 'passed'
  if (exemption === 'expired') status = 'failing'
  else if (!attempts.length) status = 'blocked'
  else if (intermittent && exemption === 'active') status = 'quarantined'
  else if (firstFailure) status = 'failing'
  return { id, status, intermittent, firstFailure, exemption }
}
