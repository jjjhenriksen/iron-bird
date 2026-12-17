import { validateEnvelope } from './index.mjs'

// Coherent engineering basis: force, length, time, current, temperature.
const units = new Map(Object.entries({
  '1': [0,0,0,0,0], N: [1,0,0,0,0], m: [0,1,0,0,0], s: [0,0,1,0,0],
  A: [0,0,0,1,0], K: [0,0,0,0,1], V: [1,1,-1,-1,0], W: [1,1,-1,0,0],
  ohm: [1,1,-1,-2,0], Pa: [1,-2,0,0,0], 'N·m': [1,1,0,0,0], 'N·m²': [1,2,0,0,0]
}))
function label(dim) {
  return dim.map((n,i) => {
    if (!Number.isSafeInteger(n)) throw Error('Invalid exponent')
    const symbol = ['N','m','s','A','K'][i]
    return n === 0 ? '' : n === 1 ? symbol : symbol + '^' + n
  }).filter(Boolean).join('·') || '1'
}
function combine(op, a, b) {
  if (op === '+' || op === '-') {
    if (label(a.dim) !== label(b.dim)) throw Error('Incompatible dimensions')
    return { value: op === '+' ? a.value + b.value : a.value - b.value, dim: a.dim }
  }
  if (op !== '*' && op !== '/') throw Error('Unknown operation')
  return {
    value: op === '*' ? a.value * b.value : a.value / b.value,
    dim: a.dim.map((n,i) => op === '*' ? n + b.dim[i] : n - b.dim[i])
  }
}

export function calculateSheet(sheet) {
  validateEnvelope(sheet)
  const { schemaVersion, projectId, id, revision, rows } = sheet
  if (!Array.isArray(rows) || !rows.length) throw Error('Expected rows')
  const byName = new Map()
  for (const row of rows) {
    if (typeof row.name !== 'string' || !row.name.trim() || byName.has(row.name)) throw Error('Invalid name')
    byName.set(row.name, row)
  }
  const active = new Set()
  const done = new Map()
  function resolve(name) {
    if (done.has(name)) return done.get(name)
    if (active.has(name)) throw Error('Calculation cycle')
    const row = byName.get(name)
    if (!row) throw Error('Missing input')
    active.add(name)
    let result
    if (row.kind === 'input' && units.has(row.unit)) {
      result = { value: row.value, dim: units.get(row.unit), inputUnit: row.unit }
    } else if (row.kind === 'formula' && typeof row.source === 'string' && row.source.trim()) {
      const { left, op, right, source } = row
      result = { ...combine(op, resolve(left), resolve(right)), formula: { left, op, right, source } }
    } else throw Error('Unknown input unit or missing formula provenance')
    if (!Number.isFinite(result.value)) throw Error('Nonfinite result')
    active.delete(name)
    done.set(name, result)
    return result
  }
  const results = rows.map(({ name }) => {
    const { dim, ...result } = resolve(name)
    return { name, ...result, unit: label(dim) }
  })
  return { schemaVersion, projectId, id, revision, results }
}
