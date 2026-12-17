import { inspectionDemo } from '../packages/proof/inspection.mjs'
import { invalidate } from '../packages/proof/records.mjs'

// Read-only comparison with the synthetic bench baseline, not a drawing edit.
export function registerDrawingConversation(api) {
  const { after, pending } = inspectionDemo()
  const original = after.contract
  const next = pending.contract
  api.registerCommand({
    name: 'drawing',
    description: 'Compare synthetic bore evidence against drawing B or C',
    acceptsArgs: true,
    requireAuth: true,
    handler({ args = '' }) {
      const revision = args.trim()
      if (![original.designRevision, next.designRevision].includes(revision)) {
        return { text: 'Synthetic bench: choose /drawing B or /drawing C.' }
      }
      const [result] = invalidate([after], [{ id: 'drawing', revision }])
      const scope = 'Synthetic bench · ' + original.specimenId + ' ' + original.dimension +
        ' · drawing ' + original.designRevision
      if (result.status === 'stale') {
        return { text: scope + ' → ' + revision + ': stale. ' + pending.reason +
          ' Next: measure the ' + next.specimenId + ' ' + next.dimension + ' at ' +
          next.conditions.replace(/ C$/, ' °C') + ' and compare its uncertainty interval with drawing ' +
          next.designRevision + '’s ' + next.nominal + ' ± ' + next.tolerance + ' ' + next.unit + ' limit.' }
      }
      return { text: scope + ': ' + result.status + '. ' + result.reason }
    }
  })
}
