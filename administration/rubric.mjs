import { createExercise } from '../packs/rubric.mjs'

// Host owns the per-exercise directory. Never use a role from request data.
export function rubricService(exerciseId, sessions) {
  if (!(sessions instanceof Map)) throw TypeError('Expected trusted session directory')
  const publisher = Object.freeze({})
  const exercise = createExercise(exerciseId, publisher)

  function requireRole(session, role) {
    const member = session && typeof session === 'object' && sessions.get(session)
    if (!member || member.role !== role) throw Error('Forbidden')
    return member.id
  }

  return Object.freeze({
    edit(session, request) {
      requireRole(session, 'instructor')
      return exercise.publish(publisher, request.criteria)
    },
    attempt(session, request) {
      const learner = requireRole(session, 'learner')
      return exercise.start(learner, request.attemptId)
    }
  })
}
