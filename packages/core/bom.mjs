function byPosition(rows) {
  if (!Array.isArray(rows)) throw TypeError('expected a bill of materials')
  const parts = new Map()
  for (const { position, partId, revision, quantity } of rows) {
    if (![position, partId, revision].every(s => typeof s === 'string' && s && s.trim() === s) ||
        !Number.isSafeInteger(quantity) || quantity < 1) throw TypeError('invalid component')
    if (parts.has(position)) throw TypeError('duplicate position')
    parts.set(position, { partId, revision, quantity })
  }
  return parts
}

// Compare supplied records only. No inspection or approval is implied.
export function compareBom(designed, asBuilt) {
  const plan = byPosition(designed)
  const actual = byPosition(asBuilt)
  const positions = new Set([...plan.keys(), ...actual.keys()])
  const deviations = []
  for (const position of [...positions].sort()) {
    const expected = plan.get(position) ?? null
    const installed = actual.get(position) ?? null
    const changes = []
    if (!expected) changes.push('extra')
    else if (!installed) changes.push('omission')
    else {
      if (expected.partId !== installed.partId) changes.push('substitution')
      if (expected.revision !== installed.revision) changes.push('revision')
      if (expected.quantity !== installed.quantity) changes.push('quantity')
    }
    if (changes.length) deviations.push({ position, changes, expected, installed })
  }
  return deviations
}
