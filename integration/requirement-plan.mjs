// Offline convention: plan revision tracks the design, not the requirement.
// Test Stand has no design ID field, so retain it alongside the gap in conditions.
export async function requirementPlan(requirements, stand, records, draft) {
  const plan = structuredClone(draft)
  const { details: trace } = await requirements.execute('trace', structuredClone(records))
  const { projectId, designId, designRevision, rows } = trace
  if (trace.synthetic !== true || rows.length !== 1 || rows[0].status !== 'untested')
    throw TypeError('Expected one untested requirement')
  if (plan.projectId !== projectId || plan.revision !== designRevision)
    throw TypeError('Plan outside traced design scope')
  if (typeof plan.conditions !== 'string' || !plan.conditions.trim() ||
      !['held', 'cleared'].includes(plan.hold)) throw TypeError('Invalid plan conditions or hold')

  const { id, revision, method, status } = rows[0]
  const gap = { projectId, designId, designRevision, requirementId: id, revision, method, status }
  plan.conditions += '\nSynthetic requirement gap: ' + JSON.stringify(gap)
  return stand.execute('plan', { plan })
}
