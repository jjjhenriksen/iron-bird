export const views = Object.freeze({
  authoring: 'Authoring', checkride: 'Checkride', replay: 'Black Box', proof: 'Proof',
})

function one(params, key) {
  const values = params.getAll(key)
  return values.length === 1 && values[0].trim() ? values[0] : null
}

// The requested pin is independent of what records happen to be available.
export function resolveNavigation(search, records) {
  const params = new URLSearchParams(search)
  const projectId = one(params, 'project')
  const revision = one(params, 'revision')
  const view = one(params, 'view')
  const matches = projectId && revision
    ? records.filter(record => record.projectId === projectId && record.revision === revision)
    : []
  return {
    projectId, revision,
    view: Object.hasOwn(views, view) ? view : null,
    record: matches.length === 1 ? matches[0] : null,
  }
}

export function navigationHref({ projectId, revision }, view) {
  if (!Object.hasOwn(views, view)) throw new TypeError('Unknown view')
  const params = new URLSearchParams({ view })
  if (projectId) params.set('project', projectId)
  if (revision) params.set('revision', revision)
  return '?' + params
}
