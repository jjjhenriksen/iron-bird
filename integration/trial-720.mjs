// Synthetic fixture protocol: the recorded reading is a JSON trial bound to
// its run and evidence ID. IDs are not authentication of independent authors.
export async function compareRecorded(reconcile, compare, criteria, before, after) {
  const { cases, rubricPin } = structuredClone(criteria)
  async function record(id, input) {
    const { details } = await reconcile.execute(id, input)
    if (details.status !== 'recorded') throw TypeError('Expected recorded trial')
    return details.observation
  }
  const [a, b] = await Promise.all([record('baseline', before), record('candidate', after)])
  for (const key of ['projectId', 'planId', 'revision', 'kind', 'specimen', 'conditions']) {
    if (a[key] !== b[key]) throw TypeError('Different trial criteria')
  }
  if (a.runId.trim() === b.runId.trim() || a.source.trim() === b.source.trim())
    throw TypeError('Reused run or evidence')

  function unpack({ reading, runId, source }) {
    const row = JSON.parse(reading)
    if (row.runId !== runId || row.source !== source) throw TypeError('Unbound reading')
    const { revision, pin, rubricPin, results } = row
    return { revision, pin, rubricPin, results }
  }
  // Keep both original pins. The comparison tool validates them against
  // the frozen roster and rubric, rather than trusting agreement alone.
  return compare.execute('paired', {
    cases, tuning: [], rubricPin, baseline: unpack(a), candidate: unpack(b)
  })
}
