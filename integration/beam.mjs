import { calculateSheet } from '../packages/core/sheet.mjs'

const source = 'Euler–Bernoulli: simply supported, central point load, PL³/(48EI)'
const input = (name, value, unit) => ({ kind: 'input', name, value, unit })
const formula = (name, left, op, right) => ({ kind: 'formula', name, left, op, right, source })

export function beamDeflection(spec) {
  const { schemaVersion, projectId, id, revision, loadN, spanM, rigidityNm2, limitM } = spec
  if (spec.support !== 'simply-supported' || spec.loading !== 'central-point' ||
      spec.model !== 'linear-elastic-constant-EI') throw Error('Unsupported beam model')
  if (![loadN, spanM, rigidityNm2, limitM].every(x => Number.isFinite(x) && x > 0))
    throw Error('Expected positive finite SI inputs')
  const sheet = calculateSheet({ schemaVersion, projectId, id, revision, rows: [
    input('P', loadN, 'N'), input('L', spanM, 'm'), input('EI', rigidityNm2, 'N·m²'),
    input('factor', 48, '1'), input('limit', limitM, 'm'),
    formula('L2', 'L', '*', 'L'), formula('L3', 'L2', '*', 'L'),
    formula('numerator', 'P', '*', 'L3'), formula('denominator', 'factor', '*', 'EI'),
    formula('deflection', 'numerator', '/', 'denominator'),
    formula('margin', 'limit', '-', 'deflection')
  ] })
  const deflectionM = sheet.results.find(row => row.name === 'deflection').value
  if (deflectionM === 0) throw Error('Deflection underflow')
  return { sheet, deflectionM, withinServiceLimit: deflectionM <= limitM,
    scope: 'Static small-deflection bending of a slender beam only; not strength or certification.' }
}
