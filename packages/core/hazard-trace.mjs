import { validateEnvelope } from './index.mjs'

const stages = ['mode', 'effect', 'hazard', 'mitigation', 'evidence']

// All IDs are local to one pinned system snapshot. Branches stay independent.
export function traceHazards(mode, records) {
  validateEnvelope(mode)
  if (!Array.isArray(records)) throw TypeError('Expected system records')
  const nodes = new Map()
  for (const row of records) {
    validateEnvelope(row)
    if (row.projectId !== mode.projectId || row.revision !== mode.revision) continue
    const { id, kind, text, next } = row
    if (nodes.has(id) || !stages.includes(kind) || typeof text !== 'string' || !text.trim() ||
        !Array.isArray(next) || new Set(next).size !== next.length ||
        next.some(key => typeof key !== 'string' || !key.trim()) ||
        (kind === 'evidence' && next.length)) throw TypeError('Invalid system record')
    nodes.set(id, row)
  }

  const paths = []
  function visit(id, path) {
    const node = nodes.get(id)
    const expected = stages[path.length]
    if (!node) {
      if (!path.length) throw RangeError('Unknown initiating mode')
      gap(path, expected, id)
      return
    }
    if (node.kind !== expected) throw TypeError('Invalid failure path step')
    const chain = [...path, { id, kind: node.kind, text: node.text }]
    if (expected === 'evidence') {
      paths.push({ chain, status: 'evidence-linked' })
    } else if (!node.next.length) {
      gap(chain, stages[chain.length], null)
    } else {
      for (const key of node.next) visit(key, chain)
    }
  }
  function gap(chain, missing, target) {
    const status = missing === 'mitigation' ? 'uncontrolled' :
      missing === 'evidence' ? 'evidence-missing' : 'incomplete'
    paths.push({ chain: [...chain], status, missing, target })
  }
  visit(mode.id, [])
  return { projectId: mode.projectId, revision: mode.revision, paths }
}
