import { calculateSheet } from '../packages/core/sheet.mjs'

const source = 'DC divider: lower resistor in parallel with load'
const input = (name, value, unit) => ({ kind: 'input', name, value, unit })
const formula = (name, left, op, right) => ({ kind: 'formula', name, left, op, right, source })

export function loadedDivider(spec) {
  const { schemaVersion, projectId, id, revision, supplyV, upperOhm, lowerOhm, loadOhm, tolerance } = spec
  if (![supplyV, upperOhm, lowerOhm, loadOhm].every(x => Number.isFinite(x) && x > 0) ||
      !Number.isFinite(tolerance) || tolerance < 0 || tolerance >= 1)
    throw Error('Expected positive DC inputs and fractional tolerance in [0,1)')
  function evaluate(upper, lower, load) {
    const sheet = calculateSheet({ schemaVersion, projectId, id, revision, rows: [
      input('supply', supplyV, 'V'), input('upper', upper, 'ohm'),
      input('lower', lower, 'ohm'), input('load', load, 'ohm'),
      formula('product', 'lower', '*', 'load'), formula('sum', 'lower', '+', 'load'),
      formula('parallel', 'product', '/', 'sum'), formula('total', 'upper', '+', 'parallel'),
      formula('scaled', 'supply', '*', 'parallel'), formula('out', 'scaled', '/', 'total')
    ] })
    const outputV = sheet.results.at(-1).value
    if (!(outputV > 0 && outputV < supplyV)) throw Error('Unresolved voltage')
    return { sheet, outputV }
  }
  const nominal = evaluate(upperOhm, lowerOhm, loadOhm)
  const corners = []
  const factors = [1 - tolerance, 1 + tolerance]
  for (const a of factors) for (const b of factors) for (const c of factors)
    corners.push(evaluate(upperOhm * a, lowerOhm * b, loadOhm * c))
  const values = [nominal, ...corners].map(x => x.outputV)
  return { nominal, tolerance, corners, minV: Math.min(...values), maxV: Math.max(...values) }
}
