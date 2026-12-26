import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

function json(file) {
  if (!lstatSync(file).isFile()) throw TypeError('Expected a regular JSON file')
  return JSON.parse(readFileSync(file, 'utf8'))
}

const valid = value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)

// The explicit list is the durable source. Rebuild rather than append on startup.
export function discoverPlugins(root = import.meta.dirname) {
  const directories = json(join(root, 'registry.json'))
  if (!Array.isArray(directories)) throw TypeError('Expected plugin directory list')
  const registry = new Map()
  for (const directory of directories) {
    if (!valid(directory)) throw TypeError('Invalid plugin directory')
    const folder = join(root, directory)
    if (!lstatSync(folder).isDirectory()) throw TypeError('Expected local directory')
    const manifest = json(join(folder, 'openclaw.plugin.json'))
    if (!valid(manifest?.id)) throw TypeError('Invalid plugin ID')
    if (registry.has(manifest.id)) throw TypeError('Duplicate plugin ID: ' + manifest.id)
    const entry = { directory, manifest }
    const file = join(folder, 'package.json')
    if (lstatSync(file, { throwIfNoEntry: false })) {
      const pkg = json(file)
      if (Object.hasOwn(pkg, 'ironBird')) {
        if (pkg.name !== manifest.id || Object.hasOwn(manifest, 'contractVersions'))
          throw TypeError('Ambiguous plugin contract metadata')
        entry.contractVersions = pkg.ironBird?.contractVersions
      }
    }
    registry.set(manifest.id, entry)
  }
  return registry
}

if (import.meta.main) console.log(JSON.stringify([...discoverPlugins().keys()]))
