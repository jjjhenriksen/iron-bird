// One externally adjudicated specialist run. Never infer a missing outcome.
export function calibration(rows) {
  if (!Array.isArray(rows)) throw new TypeError('Expected case records')
  const groups = new Map()
  const seen = new Set()
  for (const row of rows) {
    const { id, discipline, outcome, confidence } = row ?? {}
    if (![id, discipline].every(s => typeof s === 'string' && s && s.trim() === s) ||
        seen.has(id)) throw new TypeError('Expected unique case ID and discipline')
    seen.add(id)
    if (!groups.has(discipline)) groups.set(discipline, { abstained: [], bins: new Map() })
    const { abstained, bins } = groups.get(discipline)
    if (outcome === 'abstain') {
      if (Object.hasOwn(row, 'confidence')) throw new TypeError('Unexpected abstention confidence')
      abstained.push(id)
      continue
    }
    if (!['correct', 'wrong'].includes(outcome) || !Number.isFinite(confidence) ||
        confidence < 0 || confidence > 1) throw new TypeError('Invalid prediction')
    if (!bins.has(confidence)) bins.set(confidence, [])
    bins.get(confidence).push({ id, outcome })
  }

  return Array.from(groups, ([discipline, { abstained, bins }]) => ({
    discipline, abstentions: abstained.length, abstained,
    buckets: Array.from(bins, ([confidence, cases]) => {
      const n = cases.length
      const correct = cases.filter(c => c.outcome === 'correct').length
      const observed = correct / n
      const gap = Number(Math.abs(confidence - observed).toFixed(12))
      return { confidence, n, correct, observed, gap, cases }
    })
  }))
}
