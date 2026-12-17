// Accept parsed JSON only. No loaders, hooks, policy or executable fields.
const envelope = ['schemaVersion', 'id', 'projectId', 'revision']
const fields = ['term', 'milestone', 'criterion', 'evidence', 'specialist', 'why']
const text = value => typeof value === 'string' && value.trim() !== ''

function validate(record, extra = []) {
  const allowed = [...envelope, ...extra]
  if (!record || Object.getPrototypeOf(record) !== Object.prototype ||
      Object.keys(record).length !== allowed.length ||
      !allowed.every(key => Object.hasOwn(record, key)) ||
      record.schemaVersion !== 1 || !text(record.id) || !text(record.projectId) ||
      !(text(record.revision) || (Number.isSafeInteger(record.revision) && record.revision > 0)) ||
      !extra.every(key => text(record[key]))) {
    throw new TypeError('Invalid record or unsupported field')
  }
}

export function compose(header, packs) {
  validate(header)
  if (!Array.isArray(packs) || !packs.length) throw new TypeError('Expected packs')
  const ids = new Set([header.id])
  const terms = new Set()
  const result = []
  for (const pack of packs) {
    validate(pack, fields)
    if (pack.projectId !== header.projectId) throw new TypeError('Wrong project')
    const term = pack.term.trim().normalize('NFKC').toLowerCase()
    if (ids.has(pack.id) || terms.has(term)) throw new TypeError('Pack conflict')
    ids.add(pack.id)
    terms.add(term)
    result.push({ ...pack })
  }
  return { ...header, packs: result }
}
