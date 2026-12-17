import { createCheckride } from './index.mjs'
import { nonblank, requireThat } from './policy.mjs'

const questions = new Map([
  ['aerospace', 'Which simulation cases bound the flight envelope, and where do they stop applying?'],
  ['civil', 'Which foundation calculations support the governing load combination?'],
  ['electrical', 'Which fault-current measurements support the protection rating?'],
  ['mechanical', 'Which tolerance stack demonstrates clearance at worst-case dimensions?'],
  ['software', 'Which regression test shows recovery after a sensor timeout?']
])

// Coordinator only. Trusted profiles and canonical directory; no host calls.
export function planFive({ id, projectId, revision, scope, pin }, profiles, principalByActor) {
  requireThat(Array.isArray(profiles) && profiles.length === questions.size, 'expected five profiles')
  requireThat(principalByActor instanceof Map, 'trusted directory required')
  const seats = new Map()
  const principals = new Set()
  for (const { discipline, id:actor, kind } of profiles) {
    requireThat(questions.has(discipline) && !seats.has(discipline), 'missing or repeated discipline')
    const principal = nonblank(principalByActor.get(nonblank(actor)))
    requireThat(actor.trim() === actor && principal.trim() === principal, 'padded identity')
    requireThat(!principals.has(principal), 'duplicate principal')
    principals.add(principal)
    seats.set(discipline, { id:actor, kind })
  }
  const disciplines = [...questions.keys()]
  const reviewers = disciplines.map(key => seats.get(key))
  const board = createCheckride({ schemaVersion:1, id, projectId, revision, scope, reviewers },
    { required:reviewers.map(row => row.id), minimum:questions.size, pin })
  const assignments = board.sessions.map((task, i) => {
    const discipline = disciplines[i]
    requireThat(task.reviewerId === seats.get(discipline).id, 'unexpected reviewer order')
    return { ...task, pin, discipline, question:questions.get(discipline) }
  })
  return { board, assignments }
}
