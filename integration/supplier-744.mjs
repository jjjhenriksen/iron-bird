import { importEvidence } from '../plugins/evidence-exchange/index.mjs'
import { review } from '../templates/projects/supplier.mjs'

// Replay the fixed S1 example, not a general approval service.
// Actor separation compares declared IDs only; no authentication.
export async function replaySupplier(impact, incoming, reviewer) {
  const scope = { projectId: 'P2', revision: 'C' }
  if (Object.hasOwn(incoming, 'projectId') || Object.hasOwn(incoming, 'revision'))
    throw Error('Scope fixed by S1')
  const lab = importEvidence({ ...incoming, ...scope })
  if (reviewer !== 'engineer' || lab.records.some(row => row.actor === reviewer))
    throw Error('Independent engineer required')
  const reports = {}
  for (const row of lab.records) {
    const report = JSON.parse(row.content)
    const kind = row.id === 'D1' ? 'drawing' : row.id === 'F1' ? 'fluid' : null
    if (!kind || report.kind !== kind || report.id !== row.id ||
        report.baseline !== 'P2-C' || report.lot !== 'B-7')
      throw Error('Report outside S1 scope')
    reports[kind] = report
  }

  const component = { id: 'seal', revision: 'A' }
  const { details } = await impact.execute('S1', {
    projectId: scope.projectId, component, nextRevision: 'B-7',
    records: [{ ...scope, id: 'seal-A-verification', kind: 'test', status: 'pass',
      reason: 'Original seal only', dependencies: [component] }]
  })
  const [prior] = details.affected
  if (prior?.id !== 'seal-A-verification' || prior.status !== 'stale')
    throw Error('Original verification not invalidated')
  const outcome = review(reports)
  return { mode: 'synthetic', change: 'S1', scope, reviewer, prior,
    manifestSha256: lab.manifestSha256, approved: lab.approved, outcome,
    reason: outcome.decision === 'hold' ? 'Require passing ' + outcome.need + ' evidence for B-7'
      : 'D1 and F1 pass for P2-C/B-7 only',
    next: 'Retain seal A until separately authorized.' }
}
