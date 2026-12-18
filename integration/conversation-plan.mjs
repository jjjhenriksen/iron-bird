import { registerProjectConversation } from './conversation.mjs'
import { decodeManifest } from '../packages/core/index.mjs'
import { triggers } from '../packages/checkride/policy.mjs'

// One offline instance per isolated conversation. Pins come from the caller,
// never from a turn. Confirmation is a JSON export, not authority to dispatch.
export function projectPlanner({ projectId, id, revision, threshold }) {
  let command, confirmed = false
  registerProjectConversation({ registerCommand(entry) { command = entry } })
  return function turn(args) {
    if (args === 'plan manual' || args === 'plan milestone') {
      if (!confirmed) return { text: 'Not run. Preview and confirm this project revision first.' }
      const reason = args.slice(5)
      const plan = triggers({ [reason]: true }, threshold)
      return { ...plan, projectId, id, revision, status: 'Not run',
        text: 'Synthetic project export: ' + JSON.stringify({ projectId, id, revision }) +
          '\n' + reason + ' review: ' + plan.depth + '. Not run. No reviewer evidence.' +
          '\nNext: inspect the scope with the project owner before dispatch.' }
    }
    confirmed = false
    const result = command.handler({ args })
    if (!result.text.startsWith('{')) return result
    const row = decodeManifest(result.text)
    if (row.projectId !== projectId || row.id !== id || row.revision !== revision)
      return { text: 'Scope mismatch. Not run. Preview the expected project revision.' }
    confirmed = true
    return { ...result, next: ['plan manual', 'plan milestone'] }
  }
}
