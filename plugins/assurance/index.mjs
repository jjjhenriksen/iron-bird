import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { traceDecision, validateEnvelope } from './core.mjs'

const text = { type: 'string', minLength: 1 }
const revision = { anyOf: [text, { type: 'integer', minimum: 1 }] }
const properties = {
  snapshot: { type: 'object', description: 'Supplied Core v1 manifest with disclosed decisions only.' },
  projectId: text, snapshotId: text, snapshotRevision: revision, decisionId: text, decisionRevision: revision
}

function inspect({ snapshot, projectId, snapshotId, snapshotRevision, decisionId, decisionRevision }) {
  validateEnvelope(snapshot)
  if (snapshot.projectId !== projectId || snapshot.id !== snapshotId || snapshot.revision !== snapshotRevision)
    throw TypeError('Snapshot pin mismatch')
  const ids = new Set([snapshot.id])
  for (const group of ['claims', 'configurations', 'evidence', 'dependencies', 'decisions']) {
    for (const row of snapshot[group]) {
      validateEnvelope(row)
      if (row.projectId !== projectId || ids.has(row.id)) throw TypeError('Invalid record scope')
      ids.add(row.id)
    }
  }
  const decision = snapshot.decisions.find(row => row.id === decisionId)
  if (!decision || decision.revision !== decisionRevision) throw TypeError('Decision pin mismatch')
  const { evidenceId, evidenceRevision } = decision.argument
  // Diagnose an absent direct citation only. Never manufacture a valid trace.
  validateEnvelope({ schemaVersion: 1, projectId, id: evidenceId, revision: evidenceRevision })
  if (!ids.has(evidenceId)) {
    return { missing: { id: evidenceId, revision: evidenceRevision } }
  }
  return { history: structuredClone(traceDecision(snapshot, decisionId)) }
}

const tool = {
  name: 'iron_bird_inspect_case',
  label: 'Inspect assurance case',
  description: 'Read a supplied, disclosed Core case at exact snapshot and decision revisions. No verdict.',
  parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
  async execute(_id, input) {
    const { snapshot, ...pins } = input
    const result = inspect(input)
    const lines = [result.missing
      ? 'Missing evidence ' + JSON.stringify(result.missing) + '. Case not validated. Request that exact record.'
      : 'Supplied records only. Check sources before relying on this case.',
      'Scope: ' + JSON.stringify(pins)]
    for (const { claim, decision, evidence } of result.history ?? []) {
      lines.push('Claim: ' + JSON.stringify(claim), 'Decision: ' + decision.decision,
        'Argument: ' + JSON.stringify(decision.argument),
        'Dissent: ' + JSON.stringify(decision.objection ?? 'None recorded'),
        'Evidence: ' + JSON.stringify(evidence))
    }
    return { content: [{ type: 'text', text: lines.join('\n') }], details: { pins, ...result } }
  }
}

export default definePluginEntry({
  id: 'iron-bird-assurance', name: 'Iron Bird Assurance',
  description: tool.description,
  register(api) { api.registerTool(tool) }
})
