import { calculateSheet } from '../packages/core/sheet.mjs'

const input = (name, value, unit) => ({ kind: 'input', name, value, unit })
const formula = (name, left, op, right) => ({ kind: 'formula', name, left, op, right,
  source: 'Planar static point weight: demand = W |x|; margin = limit − demand' })

export function jointTorque(spec) {
  const { schemaVersion, projectId, id, revision, weightN, limitNm, poses } = spec
  if (![weightN, limitNm].every(x => Number.isFinite(x) && x > 0) ||
      !Array.isArray(poses) || !poses.length) throw RangeError('Expected weight, limit and poses')
  const rows = [input('weight', weightN, 'N'), input('limit', limitNm, 'N·m')]
  const names = new Set()
  for (const { name, xM, yM } of poses) {
    if (typeof name !== 'string' || !name.trim() || names.has(name) ||
        ![xM, yM].every(Number.isFinite)) throw Error('Invalid pose')
    names.add(name)
    rows.push(input(name + '.arm', Math.abs(xM), 'm'),
      formula(name + '.demand', 'weight', '*', name + '.arm'),
      formula(name + '.margin', 'limit', '-', name + '.demand'))
  }
  const sheet = calculateSheet({ schemaVersion, projectId, id, revision, rows })
  const values = new Map(sheet.results.map(row => [row.name, row.value]))
  const results = poses.map(({ name, xM, yM }) => {
    const demandNm = values.get(name + '.demand')
    if (xM !== 0 && demandNm === 0) throw RangeError('Torque underflow')
    const marginNm = values.get(name + '.margin')
    return { name, xM, yM, demandNm, marginNm, exceeds: marginNm < 0 }
  })
  const minimumMarginNm = results.reduce((min, pose) => Math.min(min, pose.marginNm), Infinity)
  return { sheet, results, minimumMarginNm, scope: 'Static point weight at supplied poses only' }
}
