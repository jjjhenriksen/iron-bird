import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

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
  const groups = JSON.parse(readFileSync(new URL('paths.json', import.meta.url), 'utf8'))
  console.log(JSON.stringify(inventory(files, groups), null, 2))
}
