// Synthetic worked example only; no authorization or live side effects.
export function review({ drawing, fluid } = {}) {
  for (const [kind, record] of [['drawing', drawing], ['fluid', fluid]]) {
    if (record?.kind !== kind || record.baseline !== 'P2-C' ||
        record.lot !== 'B-7' || record.result !== 'pass' || typeof record.id !== 'string' || !record.id.trim() || record.id !== record.id.trim())
      return { decision: 'hold', need: kind }
  }
  if (drawing.id === fluid.id) return { decision: 'hold', need: 'distinct reports' }
  return { decision: 'accept', scope: 'P2-C/B-7', reports: [drawing.id, fluid.id] }
}
