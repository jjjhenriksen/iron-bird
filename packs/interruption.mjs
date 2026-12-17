// One synthetic walkthrough split at interruption. Completion means coverage
// of required steps, not correct order or safe execution. Positions are 1-based.
export function assessRecovery({ required, critical, before, after }) {
  for (const list of [required, critical, before, after]) {
    if (!Array.isArray(list)) throw new TypeError('Expected step list')
    for (const id of list) {
      if (typeof id !== 'string' || !id || id.trim() !== id) throw new TypeError('Invalid step')
    }
  }
  const needed = new Set(required)
  if (!needed.size || needed.size !== required.length || critical.some(id => !needed.has(id))) {
    throw new TypeError('Invalid step criteria')
  }
  const once = new Set(critical)
  const first = new Map()
  const duplicates = []
  for (const [index, step] of [...before, ...after].entries()) {
    if (!first.has(step)) first.set(step, index + 1)
    else if (once.has(step)) {
      duplicates.push({ step, first: first.get(step), repeated: index + 1,
        phase: index < before.length ? 'before' : 'after' })
    }
  }
  return { complete: required.every(step => first.has(step)), duplicates }
}
