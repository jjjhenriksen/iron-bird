// One bounded teaching example, not an importer for arbitrary histories.
export const root = Object.freeze({
  schemaVersion: 1, projectId: 'retry-bench', id: 'A', revision: 1,
  text: 'Draft: normal-path latency limit.', parent: null
})

export function forkHistory(limit) {
  if (!['240', '300'].includes(limit)) throw RangeError('Unknown retry limit')
  const copy = { ...root, id: 'B', parent: { projectId: root.projectId, id: 'A', revision: 1 } }
  return JSON.stringify([root, copy, { ...copy, revision: 2, text: 'Draft: retry limit ' + limit + ' ms.' }])
}

export function restore(saved) {
  if (![forkHistory('240'), forkHistory('300')].includes(saved)) throw Error('Unrecognized history')
  const child = JSON.parse(saved)[2]
  return {
    projectId: child.projectId, revision: 'B2',
    authoring: child.text + ' Forked from A1.',
    checkride: child.text + ' Not run. No seals collected for B2.',
    replay: 'No supplied events for B2.'
  }
}
