import { randomUUID } from 'node:crypto'
import { encodeManifest, normalizeConfiguration } from '../packages/core/index.mjs'

// Synthetic OpenClaw adapter only. Register a fresh instance per isolated
// conversation, never on a shared host. A preview ID is not authorization.
export function registerProjectConversation(api) {
  let pending
  api.registerCommand({
    name: 'project',
    description: 'Preview synthetic project settings and confirm a JSON export',
    acceptsArgs: true,
    requireAuth: true,
    handler({ args = '' }) {
      const turn = args.trim()
      if (/^preview(\s|$)/.test(turn)) {
        pending = undefined
        try {
          const manifest = normalizeConfiguration('conversation', turn.slice(8))
          const json = encodeManifest(manifest)
          const confirm = 'confirm ' + randomUUID()
          pending = { confirm, json }
          return { text: 'Preview only:\n' + json + '\nReply with /project ' + confirm }
        } catch (error) {
          if (!(error instanceof TypeError || error instanceof SyntaxError)) throw error
          return { text: 'Preview refused. Use valid project JSON without policy settings.' }
        }
      }
      if (pending && turn === pending.confirm) {
        const { json } = pending
        pending = undefined
        return { text: json }
      }
      return { text: 'No matching confirmation. Start with /project preview <project JSON>.' }
    }
  })
}
