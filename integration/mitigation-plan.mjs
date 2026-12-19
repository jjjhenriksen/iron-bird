import { isDeepStrictEqual } from 'node:util'

// Retain mode and mitigation independently of the current Risk snapshot.
// Test Stand accepts conditions as text, not an extra plan property.
export async function mitigationPlan(risk, stand, retained, current, draft) {
  const { mode, mitigation } = structuredClone(retained)
  const snapshot = structuredClone(current)
  const plan = structuredClone(draft)
  const { details: trace } = await risk.execute('trace', snapshot)
  const row = snapshot.records.find(record => record.id === mitigation.id)
  const reachable = trace.paths.some(path => path.chain.some(step =>
    step.kind === 'mitigation' && step.id === mitigation.id &&
    step.text === mitigation.text && step.source === mitigation.source))
  if (!reachable || !isDeepStrictEqual(snapshot.mode, mode) || !isDeepStrictEqual(row, mitigation))
    throw TypeError('Stale or unreachable mitigation; review the Risk snapshot.')
  if (trace.projectId !== mode.projectId || trace.modeId !== mode.id || trace.revision !== mode.revision)
    throw TypeError('Risk trace target differs from the retained mode.')
  const { residualRisk } = trace
  if (residualRisk !== 'unresolved') throw TypeError('Expected unresolved residual risk')
  if (plan.projectId !== trace.projectId || plan.revision !== trace.revision ||
      typeof plan.conditions !== 'string' || !plan.conditions.trim() ||
      !['held', 'cleared'].includes(plan.hold)) throw TypeError('Invalid plan scope or hold')

  const marker = 'Verification criterion:'
  if (plan.conditions.split(/[\r\n]/).some(line => line.trimStart().startsWith(marker)))
    throw TypeError('Plan already bound to a mitigation; supply a fresh draft.')

  const criterion = { projectId: trace.projectId, revision: trace.revision, modeId: trace.modeId,
    mitigationId: row.id, verify: row.text, source: row.source }
  plan.conditions += '\n' + marker + ' ' + JSON.stringify(criterion)
  const result = await stand.execute('plan', { plan: structuredClone(plan) })
  if (result.details.status !== 'not-run' || !isDeepStrictEqual(result.details.plan, plan))
    throw TypeError('Expected the pinned plan only')
  return { ...result, details: { ...result.details, criterion, residualRisk } }
}
