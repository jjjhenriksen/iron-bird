import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

// Discover only mapping documents, never infer assignments from directory names.
export function readObligations(paths, read = path =>
  readFileSync(new URL('../' + path, import.meta.url), 'utf8')) {
  const groups = Object.create(null)
  for (const path of paths) {
    if (!path.startsWith('formal/obligations/')) continue
    if (!/^formal\/obligations\/[a-z0-9-]+\.json$/.test(path)) {
      throw Error('Invalid obligation filename: ' + path)
    }
    const shard = JSON.parse(read(path))
    if (!shard || typeof shard !== 'object' || Array.isArray(shard)) {
      throw Error('Invalid obligation document: ' + path)
    }
    for (const [property, files] of Object.entries(shard)) {
      if (!Array.isArray(files)) throw Error('Invalid obligation in ' + path)
      // Preserve duplicates so inventory can reject them globally.
      groups[property] = (groups[property] ?? []).concat(files)
    }
  }
  return groups
}

export function inventory(paths, groups) {
  const assigned = new Map()
  for (const [property, files] of Object.entries(groups)) {
    if (!property.trim() || !Array.isArray(files)) throw Error('Invalid obligation')
    for (const file of files) {
      if (assigned.has(file)) throw Error('Duplicate mapping: ' + file)
      assigned.set(file, property)
    }
  }
  const current = new Set(paths)
  const missing = [...current].filter(file => !assigned.has(file))
  const stale = [...assigned.keys()].filter(file => !current.has(file))
  if (missing.length || stale.length) throw Error(JSON.stringify({ missing, stale }))
  return [...current].sort().map(path => ({ path, property: assigned.get(path), status: 'open' }))
}

if (import.meta.main) {
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: new URL('../', import.meta.url), encoding: 'utf8' }).split('\0').filter(Boolean)
  const groups = readObligations(files)
  console.log(JSON.stringify(inventory(files, groups), null, 2))
}
