import { inspectionDemo } from '../packages/proof/inspection.mjs'
import { invalidate } from '../packages/proof/records.mjs'

// Read-only comparison with the synthetic bench baseline, not a drawing edit.
export function registerDrawingConversation(api) {
  const { after } = inspectionDemo()
  api.registerCommand({
    name: 'drawing',
    description: 'Compare synthetic bore evidence against drawing B or C',
    acceptsArgs: true,
    requireAuth: true,
    handler({ args = '' }) {
      const revision = args.trim()
      if (!['B', 'C'].includes(revision)) {
        return { text: 'Synthetic bench: choose /drawing B or /drawing C.' }
      }
      const [result] = invalidate([after], [{ id: 'drawing', revision }])
      const scope = 'Synthetic bench · S1 bore diameter · drawing B'
      if (result.status === 'stale') {
        return { text: scope + ' → ' + revision + ': stale. The S1 reading does not cover S2. ' +
          'Next: measure the S2 bore at 20 °C and compare its uncertainty interval with drawing C’s 10 ± 0.02 mm limit.' }
      }
      return { text: scope + ': ' + result.status + '. ' + result.reason }
    }
  })
}
