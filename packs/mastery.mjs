const id = value => typeof value === 'string' && value.length > 0 && value.trim() === value

// Trusted, chronological observations for one synthetic learner and skill.
export function transferRecord(learnerId, skill, observations) {
  if (!id(learnerId) || !id(skill) || !Array.isArray(observations))
    throw TypeError('Expected learner, skill and observations')
  const seen = new Set()
  const attempts = new Set()
  const evidence = new Set()
  const credited = []
  const excluded = []
  for (const { attempt, family, evidenceId, unseen, assisted, status, skill: assessed } of observations) {
    const { exerciseId, attemptId, rubric } = attempt
    if (attempt.synthetic !== true || attempt.learnerId !== learnerId || assessed !== skill ||
        ![exerciseId, attemptId, family, evidenceId].every(id) ||
        !Number.isSafeInteger(rubric?.revision) || rubric.revision < 1 ||
        !Array.isArray(rubric.criteria) || !rubric.criteria.includes(skill) ||
        !['passed', 'failed'].includes(status) || typeof unseen !== 'boolean' ||
        typeof assisted !== 'boolean' || attempts.has(attemptId) || evidence.has(evidenceId))
      throw TypeError('Invalid or duplicate transfer observation')
    attempts.add(attemptId)
    evidence.add(evidenceId)
    const link = { family, exerciseId, attemptId, evidenceId, rubricRevision: rubric.revision }
    const reasons = []
    if (!unseen || seen.has(family)) reasons.push('previously seen')
    if (assisted) reasons.push('assisted')
    if (status !== 'passed') reasons.push('not passed')
    seen.add(family)
    if (reasons.length) excluded.push({ ...link, reasons })
    else credited.push(link)
  }
  return { synthetic: true, learnerId, skill, requiredFamilies: 2,
    mastered: credited.length >= 2, credited, excluded }
}
