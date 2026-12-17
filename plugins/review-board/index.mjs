import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { createCheckride } from './checkride/index.mjs'
import { requireThat as check, nonblank } from './checkride/policy.mjs'
import manifest from './openclaw.plugin.json' with { type: 'json' }

const config = manifest.configSchema
const { projectId, revision, scope, pin } = config.properties
function record(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
}
const agent = record({ id: projectId, kind: { type: 'string', const: 'agent' } })
const parameters = record({
  schemaVersion: { type: 'integer', const: 1 }, id: projectId, projectId, revision, scope, pin,
  reviewers: { type: 'array', items: agent, minItems: 2 }
})

// Direct harness calls must not rely on host schema validation.
function exact(value, schema) {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === schema.required.length &&
    schema.required.every(key => Object.hasOwn(value, key)), 'unexpected or missing fields')
}

function plan(policy, input) {
  exact(policy, config)
  check(policy.allowPlanning === true && Number.isSafeInteger(policy.minimum), 'planning denied')
  check(Array.isArray(policy.required) && new Set(policy.required).size === policy.required.length,
    'invalid specialist policy')
  for (const id of policy.required) nonblank(id)
  exact(input, parameters)
  for (const key of ['projectId', 'revision', 'scope', 'pin']) {
    check(input[key] === policy[key], 'outside authorized snapshot')
  }
  check(Array.isArray(input.reviewers), 'expected roster')
  for (const reviewer of input.reviewers) {
    exact(reviewer, agent)
    check(nonblank(reviewer.id).trim() === reviewer.id, 'untrimmed reviewer')
  }
  const board = createCheckride(input, policy)
  const assignments = board.sessions.map(({ reviewerId }) => ({ reviewerId }))
  check(assignments.length === input.reviewers.length &&
    assignments.every(({ reviewerId }, i) => reviewerId === input.reviewers[i].id), 'assignment mismatch')
  const { schemaVersion, id, projectId, revision, scope, pin } = input
  return { schemaVersion, id, projectId, revision, scope, pin, assignments,
    status: 'planned', isolationEvidence: 'unattested', archived: false }
}

export default definePluginEntry({
  id: manifest.id, name: manifest.name, description: 'Plan a pinned Checkride without running it.',
  register(api) {
    api.registerTool({
      name: 'iron_bird_review_plan', label: 'Plan Checkride',
      description: 'Check an agent roster against protected policy and return assignments only.',
      parameters,
      async execute(_callId, args) {
        const details = plan(structuredClone(api.pluginConfig), structuredClone(args))
        const text = 'Planned ' + details.assignments.length + ' assignments. No sessions started; not archived.'
        return { content: [{ type: 'text', text }], details }
      }
    })
  }
})
