// Offline convention: plan revision tracks the design, not the requirement.
// Test Stand has no design ID field, so retain it alongside the gap in conditions.
export async function requirementPlan(requirements, stand, records, draft) {
  const design = { ...records.design }
  const requirement = { ...records.requirement }
  // The matrix counts earlier revisions of this target as stale, not untested.
  const hasChecks = records.evidence.some(item => item.requirement.id === requirement.id &&
    item.design.id === design.id && item.method === requirement.method)
  const plan = structuredClone(draft)
  const { details: trace } = await requirements.execute('trace', structuredClone(records))
  const { projectId, designId, designRevision, rows } = trace
  if (trace.synthetic !== true || rows.length !== 1 || rows[0].status !== 'untested')
    throw TypeError('Expected one untested requirement')
  const [row] = rows
  if (projectId !== design.projectId || projectId !== requirement.projectId ||
      designId !== design.id || designRevision !== design.revision ||
      row.id !== requirement.id || row.revision !== requirement.revision || row.method !== requirement.method)
    throw TypeError('Requirements trace target differs from the submitted records')
  if (hasChecks) throw TypeError('Untested trace contradicts submitted evidence')
  if (plan.projectId !== projectId || plan.revision !== designRevision)
    throw TypeError('Plan outside traced design scope')
  if (typeof plan.conditions !== 'string' || !plan.conditions.trim() ||
      !['held', 'cleared'].includes(plan.hold)) throw TypeError('Invalid plan conditions or hold')

  const marker = 'Synthetic requirement gap:'
  if (plan.conditions.split(/[\r\n]/).some(line => line.trimStart().startsWith(marker)))
    throw TypeError('Plan already bound to a requirement gap; supply a fresh draft.')

  const { id, revision, method, status } = row
  const gap = { projectId, designId, designRevision, requirementId: id, revision, method, status }
  plan.conditions += '\n' + marker + ' ' + JSON.stringify(gap)
  return stand.execute('plan', { plan })
}
