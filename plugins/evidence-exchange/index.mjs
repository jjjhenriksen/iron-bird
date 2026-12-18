import { createHash } from 'node:crypto'

const hash = text => createHash('sha256').update(text, 'utf8').digest('hex')
const text = { type: 'string', minLength: 1 }
const revision = { anyOf: [text, { type: 'integer', minimum: 1 }] }
const shape = properties => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false
})
const record = shape({
  projectId: text, revision, id: text, source: text, actor: text, content: text,
  mode: { type: 'string', enum: ['synthetic'] }
})
const parameters = shape({
  projectId: text, revision,
  ids: { type: 'array', minItems: 1, uniqueItems: true, items: text },
  records: { type: 'array', minItems: 1, items: record }
})

function valid(value) {
  return typeof value === 'string' && value.isWellFormed() && value.trim().length > 0
}

function exact(value, schema) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === schema.required.length &&
    schema.required.every(key => Object.hasOwn(value, key))
}

export function exportEvidence(input) {
  if (!exact(input, parameters)) throw TypeError('Expected an explicit evidence selection')
  const { projectId, revision, ids, records } = input
  if (!valid(projectId) || !(valid(revision) || (Number.isSafeInteger(revision) && revision > 0)) ||
      !Array.isArray(ids) || !ids.length || !Array.isArray(records))
    throw TypeError('Invalid scope')
  const wanted = new Set(ids)
  if (wanted.size !== ids.length || ![...wanted].every(valid)) throw TypeError('Invalid IDs')

  const selected = new Map()
  for (const row of records) {
    if (row?.projectId !== projectId || row.revision !== revision || !wanted.has(row.id)) continue
    if (selected.has(row.id)) throw Error('Ambiguous evidence')
    if (!exact(row, record) || row.mode !== 'synthetic' || ![row.source, row.actor, row.content].every(valid))
      throw TypeError('Expected synthetic evidence with provenance')
    selected.set(row.id, row)
  }
  if (selected.size !== wanted.size) throw Error('Missing evidence')

  const files = {}
  const entries = ids.map((id, index) => {
    const { source, actor, content } = selected.get(id)
    const path = 'evidence-' + (index + 1) + '.txt'
    files[path] = content
    return { id, source, actor, path, sha256: hash(content) }
  })
  const manifest = JSON.stringify({ version: 1, mode: 'synthetic', projectId, revision, entries })
  return { bundle: { manifest, files }, manifestSha256: hash(manifest) }
}

export default {
  id: 'iron-bird-evidence-exchange',
  register(api) {
    api.registerTool({
      name: 'iron_bird_export_evidence',
      label: 'Export synthetic evidence',
      description: 'Bundle only the selected synthetic records in memory. No publication or authentication.',
      parameters,
      async execute(_callId, args) {
        const details = exportEvidence(args)
        const count = Object.keys(details.bundle.files).length
        return { content: [{ type: 'text', text:
          'Synthetic export: ' + count + ' records. Not authenticated. Keep the manifest SHA-256 separately: ' +
          details.manifestSha256 }], details }
      }
    })
  }
}
