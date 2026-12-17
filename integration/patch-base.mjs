// Trusted base: one immutable revision and its complete JSON text file table.
// Only simulate whole-file replacements. No permission check or disk writes.
export function dryRunPatch(base, patch) {
  const revision = base?.revision
  if (!(Number.isSafeInteger(revision) && revision > 0 ||
        typeof revision === 'string' && revision.trim()) ||
      typeof base.projectId !== 'string' || !base.projectId.trim() ||
      patch?.projectId !== base.projectId || patch.baseRevision !== revision) {
    throw new Error('Patch base mismatch')
  }
  if (!base.files || Object.getPrototypeOf(base.files) !== Object.prototype ||
      !Array.isArray(patch.changes) || !patch.changes.length) {
    throw new TypeError('Expected files and changes')
  }
  const proposed = { ...base.files }
  const seen = new Set()
  for (const change of patch.changes) {
    const { path, before, after } = change
    if (typeof path !== 'string' || !path || seen.has(path) ||
        !Object.hasOwn(proposed, path) || typeof before !== 'string' ||
        proposed[path] !== before || typeof after !== 'string') {
      throw new Error('Patch context mismatch')
    }
    seen.add(path)
    proposed[path] = after
  }
  return proposed
}
