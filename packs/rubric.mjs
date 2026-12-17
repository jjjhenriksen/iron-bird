const nonblank = value => typeof value === 'string' && value.trim().length > 0

// One synthetic exercise per instance. The trusted caller retains the instructor
// object; neither its display name nor a user-supplied role confers authority.
export function createExercise(exerciseId, instructor) {
  if (!nonblank(exerciseId) || !instructor || typeof instructor !== 'object')
    throw new TypeError('Expected an exercise ID and instructor identity')

  const attempts = new Map()
  let current

  function publish(actor, criteria) {
    if (actor !== instructor) throw new Error('Instructor required')
    if (!Array.isArray(criteria)) throw new TypeError('Expected criteria')
    const snapshot = [...criteria]
    if (!snapshot.length || !snapshot.every(nonblank))
      throw new TypeError('Expected nonblank criteria')
    current = Object.freeze({
      revision: (current?.revision ?? 0) + 1,
      criteria: Object.freeze(snapshot)
    })
    return current
  }

  function start(learnerId, attemptId) {
    if (!current) throw new Error('No instructor rubric published')
    if (!nonblank(learnerId) || !nonblank(attemptId))
      throw new TypeError('Expected learner and attempt IDs')
    const saved = attempts.get(attemptId)
    if (saved) {
      if (saved.learnerId !== learnerId) throw new Error('Attempt belongs to another learner')
      return saved
    }
    const attempt = Object.freeze({
      synthetic: true, exerciseId, learnerId, attemptId, rubric: current
    })
    attempts.set(attemptId, attempt)
    return attempt
  }

  return Object.freeze({ publish, start })
}
