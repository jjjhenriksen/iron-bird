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

const incoming = shape({
  projectId: text, revision, expectedManifestSha256: text,
  provenance: { type: 'array', minItems: 1, items: shape({ id: text, actor: text, source: text }) },
  bundle: shape({ manifest: text, files: { type: 'object', additionalProperties: text } })
})

export function importEvidence(input) {
  if (!exact(input, incoming) || !exact(input.bundle, incoming.properties.bundle))
    throw TypeError('Expected bundle and independent import criteria')
  const { projectId, revision, provenance, expectedManifestSha256, bundle } = input
  const { manifest, files } = bundle
  if (!valid(manifest) || hash(manifest) !== expectedManifestSha256)
    throw Error('Manifest digest mismatch')
  if (!Array.isArray(provenance) || !files || typeof files !== 'object' || Array.isArray(files) ||
      Object.keys(files).length !== provenance.length) throw Error('Unexpected file inventory')

  // Never resolve paths from the sender. Reconstruct the v1 bytes from receiver criteria.
  const records = provenance.map((row, i) => {
    const path = 'evidence-' + (i + 1) + '.txt'
    if (!exact(row, incoming.properties.provenance.items) || !Object.hasOwn(files, path))
      throw Error('Missing file or invalid provenance')
    return { projectId, revision, id: row.id, actor: row.actor, source: row.source,
      mode: 'synthetic', content: files[path] }
  })
  const expected = exportEvidence({ projectId, revision, ids: records.map(row => row.id), records })
  if (expected.bundle.manifest !== manifest) throw Error('Scope, provenance or file digest mismatch')
  return { projectId, revision, manifestSha256: expectedManifestSha256, records, approved: false }
}

export default {
  id: 'iron-bird-evidence-exchange',
  register(api) {
    api.registerTool({
      name: 'iron_bird_import_evidence',
      label: 'Validate synthetic lab evidence',
      description: 'Compare with independently supplied pins and provenance. No approval or storage.',
      parameters: incoming,
      async execute(_callId, args) {
        let details
        try {
          details = importEvidence(args)
        } catch (error) {
          if (!['Manifest digest mismatch', 'Unexpected file inventory',
            'Missing file or invalid provenance', 'Scope, provenance or file digest mismatch'].includes(error.message)) throw error
          return { isError: true, details: { status: 'blocked', approved: false },
            content: [{ type: 'text', text: 'Import blocked. No records imported. Compare the project, revision, sources, actors and files with the original export. Check the separately saved manifest digest; do not replace it with the incoming digest.' }] }
        }
        return { content: [{ type: 'text', text:
          'Synthetic import: ' + details.records.length + ' records for ' +
          JSON.stringify([details.projectId, details.revision]) +
          '. Unapproved. Review the declared sources and actors; identity is not authenticated.' }], details }
      }
    })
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
