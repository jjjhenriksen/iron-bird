import { isDeepStrictEqual } from 'node:util'

// Retain mode and mitigation independently of the current Risk snapshot.
// Test Stand accepts conditions as text, not an extra plan property.
export async function mitigationPlan(risk, stand, retained, current, draft) {
  const { mode, mitigation } = structuredClone(retained)
  const snapshot = structuredClone(current)
  const plan = structuredClone(draft)
  const { details: trace } = await risk.execute('trace', structuredClone(snapshot))
  const records = new Map(snapshot.records.map(record => [record.id, record]))
  const row = records.get(mitigation.id)
  const stages = ['mode', 'effect', 'hazard', 'mitigation']
  const reachable = records.size === snapshot.records.length && trace.paths.some(({ chain }) =>
    chain[0]?.id === mode.id && chain[3]?.id === mitigation.id &&
    stages.every((kind, index) => {
      const step = chain[index]
      const record = records.get(step?.id)
      return step?.kind === kind && record?.kind === kind &&
        record.projectId === mode.projectId && record.revision === mode.revision &&
        record.text === step.text && record.source === step.source &&
        (kind === 'mitigation' || Array.isArray(record.next) && record.next.includes(chain[index + 1]?.id))
    }))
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
