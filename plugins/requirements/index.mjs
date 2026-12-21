import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { tool } from './trace.mjs'

export default definePluginEntry({
  id: 'iron-bird-requirements',
  name: 'Iron Bird Requirements',
  description: 'Trace a requirement to its revision-specific verification evidence.',
  register(api) { api.registerTool(tool) }
})
