// Use the criterion pinned at the start of this synthetic bench attempt.
// Never interpolate the submission, rubric text or a keyed result.
export function benchHint(attempt, work) {
  const rubric = attempt?.rubric
  const criterion = 'measurement-uncertainty'
  if (attempt?.synthetic !== true || attempt.exerciseId !== 'bench' ||
      !Array.isArray(rubric?.criteria) || !rubric.criteria.includes(criterion) ||
      !Number.isSafeInteger(rubric.revision) || rubric.revision < 1 ||
      !Number.isFinite(work?.reading)) return null

  const uncertainty = work.uncertainty
  if (uncertainty != null && !(typeof uncertainty === 'string' && !uncertainty.trim()))
    return null

  return {
    criterion,
    revision: rubric.revision,
    question: 'Which interval applies to your reading once you include measurement uncertainty?'
  }
}
