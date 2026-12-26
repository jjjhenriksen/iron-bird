function versions(list) {
  if (!Array.isArray(list)) throw TypeError('Expected contract versions')
  for (const value of list) {
    if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(value) ||
        !value.split('.').map(Number).every(Number.isSafeInteger))
      throw TypeError('Invalid contract version')
  }
  return new Set(list)
}

function compare(a, b) {
  const [major, minor, patch] = a.split('.').map(Number)
  const [x, y, z] = b.split('.').map(Number)
  return major - x || minor - y || patch - z
}

// Accept only an explicit intersection, never infer backward compatibility.
export function loadCompatible(registry, id, supported, load) {
  const entry = registry.get(id)
  if (!entry || entry.manifest.id !== id) throw RangeError('Unknown plugin')
  const host = versions(supported)
  const offered = versions(Object.hasOwn(entry, 'contractVersions')
    ? entry.contractVersions : entry.manifest.contractVersions)
  const shared = [...host].filter(v => offered.has(v)).sort(compare)
  if (!shared.length) throw RangeError('No shared plugin contract')
  return load(entry, shared.at(-1))
}
