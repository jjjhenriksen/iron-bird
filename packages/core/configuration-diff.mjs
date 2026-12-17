function components(snapshot) {
  const rows = JSON.parse(snapshot.text)?.components
  if (!Array.isArray(rows)) throw TypeError('Expected a component list')
  const revisions = new Map()
  for (const row of rows) {
    const { id, revision } = row ?? {}
    if (typeof id !== 'string' || !id || id.trim() !== id || revisions.has(id)) {
      throw TypeError('Expected a unique component ID')
    }
    if (!(typeof revision === 'string' && revision.trim()) &&
        !(Number.isSafeInteger(revision) && revision > 0)) {
      throw TypeError('Invalid component revision')
    }
    revisions.set(id, revision)
  }
  return revisions
}

function pin({ projectId, id, revision }) {
  return { projectId, id, revision }
}

// Resolve both pins in one openDesigns history; never substitute the latest edit.
export function diffConfiguration(designs, baseline, candidate) {
  const left = designs.read(baseline)
  const right = designs.read(candidate)
  const a = components(left)
  const b = components(right)
  const changes = []
  const ids = new Set([...a.keys(), ...b.keys()])
  for (const id of [...ids].sort()) {
    const before = a.get(id) ?? null
    const after = b.get(id) ?? null
    if (before === after) continue
    const kind = before === null ? 'added' : after === null ? 'removed' : 'changed'
    changes.push({ id, kind, before, after })
  }
  return { baseline: pin(left), candidate: pin(right), changes }
}
