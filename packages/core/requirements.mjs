// One project per snapshot. Coverage means linked evidence, never a passing check.
const levels = ['need', 'criterion', 'check', 'result']
function level(ref) {
  if (typeof ref !== 'string' || !/^(need|criterion|check|result):[\w.-]+@[1-9]\d*$/.test(ref)) {
    throw Error('expected kind:id@revision')
  }
  return levels.indexOf(ref.split(':')[0])
}

export function requirementsIndex(rows) {
  const parents = new Map()
  const children = new Map()
  const current = new Set()
  for (const { ref, links, active } of rows) {
    const depth = level(ref)
    if (parents.has(ref) || !Array.isArray(links) || (!depth && links.length) ||
        new Set(links).size !== links.length || typeof active !== 'boolean') {
      throw Error('invalid trace row')
    }
    for (const parent of links) {
      if (level(parent) !== depth - 1) throw Error('invalid trace step')
      if (!children.has(parent)) children.set(parent, [])
      children.get(parent).push(ref)
    }
    parents.set(ref, [...links])
    if (active) current.add(ref)
  }

  // Only complete paths enter the indexes. Retain historical paths for audit.
  const forward = new Map()
  const backward = new Map()
  const dangling = []
  const covered = new Set()
  function visit(ref, tail) {
    const path = [ref, ...tail]
    const links = parents.get(ref)
    if (!links || (level(ref) && !links.length)) {
      dangling.push(path)
    } else if (level(ref)) {
      for (const parent of links) visit(parent, path)
    } else {
      const result = path.at(-1)
      if (!forward.has(ref)) forward.set(ref, [])
      if (!backward.has(result)) backward.set(result, [])
      forward.get(ref).push(path)
      backward.get(result).push([...path].reverse())
      if (path.every(key => current.has(key))) covered.add(path[1])
    }
  }
  for (const ref of parents.keys()) if (level(ref) === 3) visit(ref, [])
  const lookup = index => ref => structuredClone(index.get(ref) ?? [])
  return {
    forward: lookup(forward), backward: lookup(backward),
    upstream: lookup(parents), downstream: lookup(children),
    dangling, covered: [...covered],
    gaps: [...current].filter(ref => level(ref) === 1 && !covered.has(ref))
  }
}
