import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { validateManifest } from './core.mjs'

const text = { type: 'string', pattern: '\\S' }
const edition = {
  type: 'object', required: ['edition', 'clauses'], additionalProperties: false,
  properties: {
    edition: text,
    clauses: { type: 'array', items: {
      type: 'object', required: ['id', 'text'], additionalProperties: false,
      properties: { id: text, text }
    } }
  }
}
const properties = {
  snapshot: { type: 'object', description: 'Disclosed synthetic Core v1 snapshot' },
  document: text, baseline: edition, candidate: edition
}

const valid = value => typeof value === 'string' && value.trim() === value && value.length > 0
function index({ edition, clauses }) {
  if (!valid(edition) || !Array.isArray(clauses)) throw TypeError('Invalid edition')
  const rows = new Map()
  for (const { id, text } of clauses) {
    if (!valid(id) || typeof text !== 'string' || !text.trim() || rows.has(id))
      throw TypeError('Invalid or duplicate clause')
    rows.set(id, text)
  }
  return rows
}

function compare({ snapshot, document, baseline, candidate }) {
  validateManifest(snapshot)
  const before = index(baseline)
  const after = index(candidate)
  if (!valid(document) || !before.size || baseline.edition === candidate.edition)
    throw TypeError('Expected one document and two distinct editions')
  const changes = new Map()
  for (const [id, body] of before) {
    if (after.get(id) !== body)
      changes.set(JSON.stringify([document, baseline.edition, id]), after.has(id) ? 'changed' : 'removed')
  }
  const claims = new Map(snapshot.claims.map(row => [row.id, row]))
  const affected = []
  for (const decision of snapshot.decisions ?? []) {
    const claim = claims.get(decision.claimId)
    for (const reference of new Set(claim.standards)) {
      if (changes.has(reference)) affected.push({
        decision: decision.id, revision: decision.revision, claim: claim.id, claimRevision: claim.revision,
        reference: JSON.parse(reference), reason: changes.get(reference)
      })
    }
  }
  return {
    project: snapshot.projectId, snapshot: snapshot.id, revision: snapshot.revision,
    document, baseline: baseline.edition, candidate: candidate.edition, affected
  }
}

const tool = {
  name: 'iron_bird_watch_standards', label: 'Standards Watch',
  description: 'Compare complete synthetic editions. Claim standards must be JSON.stringify([document, edition, clauseId]) strings.',
  parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
  async execute(_id, input) {
    const details = compare(input)
    const text = (details.affected.length ? 'Review flagged decisions.' : 'No exact changed citations found.') +
      ' Synthetic direct citations only. Check coverage manually. Baseline unchanged; no compliance assessment.\n' +
      JSON.stringify(details)
    return { content: [{ type: 'text', text }], details }
  }
}

export default definePluginEntry({
  id: 'iron-bird-standards-watch', name: 'Iron Bird Standards Watch',
  description: tool.description,
  register(api) { api.registerTool(tool) }
})
