import { nonblank, requireThat } from './policy.mjs'

function identity(value) {
  requireThat(nonblank(value).trim() === value, 'unexpected identity padding')
  return value
}

// One work item. The trusted caller supplies the original assignments and a
// separate map from actor IDs to final canonical principal IDs across sessions.
// Success means separation only: no identity authentication or authority grant.
export function preflightDuties(assignments, principalByActor) {
  requireThat(principalByActor instanceof Map, 'trusted principal map required')
  const principals = new Set()
  for (const duty of ['design', 'safety', 'verification']) {
    const field = Object.getOwnPropertyDescriptor(assignments, duty)
    const actor = identity(field?.value)
    const principal = identity(principalByActor.get(actor))
    requireThat(!principals.has(principal), 'distinct principals required')
    principals.add(principal)
  }
  return { separated:true }
}

// Trusted caller pins the work item and supplies complete original authorship.
// No release authorization, even on success.
export function preflightRelease(workId, candidate, designersByWork, principalByActor) {
  requireThat(designersByWork instanceof Map && principalByActor instanceof Map, 'trusted maps required')
  const designers = designersByWork.get(identity(workId))
  requireThat(Array.isArray(designers) && designers.length > 0, 'missing design attribution')
  const resolve = actor => identity(principalByActor.get(identity(actor)))
  const releaser = resolve(candidate)
  for (const designer of designers)
    requireThat(resolve(designer) !== releaser, 'distinct principals required')
  return { separated:true }
}
