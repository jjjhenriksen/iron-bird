import { isDeepStrictEqual } from 'node:util'
import { checkTraveler } from './traveler.mjs'

// Validate a complete synthetic log, not permission to operate equipment.
export function validateAssembly(designs, saved, current, events) {
  if (checkTraveler(designs, saved, current).status !== 'current')
    throw Error('Stale traveler')
  const { assembly } = JSON.parse(designs.read(saved.baseline).text)
  if (!Array.isArray(assembly) || assembly.length !== saved.steps.length)
    throw Error('Expected one rule per traveler step')

  // Traveler order is fixed. Every cycle necessarily contains a non-earlier edge.
  for (const [index, rule] of assembly.entries()) {
    const { requires, hold } = rule ?? {}
    if (typeof hold !== 'boolean' || !Array.isArray(requires) ||
        new Set(requires).size !== requires.length ||
        !requires.every(n => Number.isSafeInteger(n) && n >= 1 && n <= index))
      throw Error('Invalid prerequisite or hold at step ' + (index + 1))
  }

  if (!Array.isArray(events)) throw Error('Expected assembly history')
  let cursor = 0
  function expect(sequence, action) {
    const row = events[cursor++]
    if (row?.sequence !== sequence || row.action !== action ||
        !isDeepStrictEqual(row.baseline, saved.baseline))
      throw Error('Expected ' + action + ' at step ' + sequence)
    return row
  }
  const evidence = new Set()
  for (const { sequence } of saved.steps) {
    expect(sequence, 'complete')
    if (assembly[sequence - 1].hold) {
      const { evidenceId } = expect(sequence, 'release')
      if (typeof evidenceId !== 'string' || !evidenceId ||
          evidenceId.trim() !== evidenceId || evidence.has(evidenceId))
        throw Error('Missing or repeated inspection evidence')
      evidence.add(evidenceId)
    }
  }
  if (cursor !== events.length) throw Error('Unexpected assembly events')
  return { synthetic: true, status: 'sequence valid', inspections: [...evidence] }
}
