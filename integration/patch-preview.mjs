// Trusted coordinator supplies complete, single-project text snapshots and
// an approved exact-file brief. No filesystem access, execution or write grant.
function pathKey(path) {
  if (typeof path !== 'string' || !path.split('/').every(part =>
    /^[A-Za-z0-9_.-]+$/.test(part) && part !== '.' && part !== '..')) {
    throw new TypeError('Invalid relative path')
  }
  return path
}

function files(snapshot) {
  if (!snapshot || Object.getPrototypeOf(snapshot) !== Object.prototype) {
    throw new TypeError('Expected JSON file table')
  }
  const result = new Map()
  for (const path of Reflect.ownKeys(snapshot)) {
    const { value } = Object.getOwnPropertyDescriptor(snapshot, path)
    if (typeof value !== 'string') throw new TypeError('Expected file text')
    result.set(pathKey(path), value)
  }
  return result
}

export function previewPatch(brief, base, proposedFiles) {
  if (!brief || !base || typeof brief.projectId !== 'string' || !brief.projectId.trim() ||
      brief.projectId !== base.projectId || brief.baseRevision !== base.revision ||
      !(Number.isSafeInteger(base.revision) && base.revision > 0 ||
        typeof base.revision === 'string' && base.revision.trim()) ||
      !Array.isArray(brief.allowedPaths)) throw new TypeError('Invalid brief or base')
  const allowed = new Set(Array.from(brief.allowedPaths, pathKey))
  const before = files(base.files)
  const after = files(proposedFiles)
  const changes = []
  for (const path of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    if (before.get(path) === after.get(path)) continue
    const kind = !before.has(path) ? 'add' : !after.has(path) ? 'delete' : 'edit'
    changes.push({ path, kind, inScope: allowed.has(path) })
  }
  return { changes, outsideScope: changes.some(change => !change.inScope) }
}
