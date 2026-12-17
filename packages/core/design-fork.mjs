import { validateEnvelope } from './index.mjs'

// One project's ordered text snapshots. Replay uses the same checks as authoring.
export function openDesigns(rows) {
  if (!Array.isArray(rows) || !rows.length) throw TypeError('Expected a design history')
  const history = []
  const designs = new Map()
  const projectId = rows[0].projectId

  function read(pin) {
    const row = designs.get(pin.id)?.get(pin.revision)
    if (!row || pin.projectId !== projectId) throw RangeError('Unknown design revision')
    return row
  }

  function append(row) {
    validateEnvelope(row)
    const { id, revision, text, parent } = row
    const versions = designs.get(id) ?? new Map()
    if (row.projectId !== projectId || revision !== versions.size + 1 ||
        typeof text !== 'string' || !text.trim()) throw TypeError('Invalid design revision')

    if (versions.size) {
      const origin = versions.get(1).parent
      if (origin === null ? parent !== null :
        parent?.projectId !== origin.projectId || parent.id !== origin.id ||
        parent.revision !== origin.revision) throw TypeError('Cannot change fork parent')
    } else if (history.length) {
      if (read(parent).text !== text) throw TypeError('Fork must copy its parent')
    } else if (parent !== null) throw TypeError('Root cannot have a parent')

    const snapshot = Object.freeze({
      schemaVersion: 1, projectId, id, revision, text,
      parent: parent === null ? null : Object.freeze({ projectId, id: parent.id, revision: parent.revision })
    })
    versions.set(revision, snapshot)
    designs.set(id, versions)
    history.push(snapshot)
    return snapshot
  }

  for (const row of rows) append(row)
  return {
    read,
    fork(pin, id) {
      const source = read(pin)
      if (designs.has(id)) throw RangeError('Design name already taken')
      return append({ ...source, id, revision: 1,
        parent: { projectId, id: source.id, revision: source.revision } })
    },
    edit(pin, text) {
      const source = read(pin)
      return append({ ...source, revision: source.revision + 1, text })
    },
    save: () => JSON.stringify(history)
  }
}
