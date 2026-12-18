const fields = ['schemaVersion', 'projectId', 'revision', 'id', 'source', 'actor', 'timestamp', 'type', 'payload']
function exact(row, keys) {
  return row && typeof row === 'object' && !Array.isArray(row) &&
    Object.keys(row).length === keys.length && keys.every(k => Object.hasOwn(row, k))
}

// Route one finding at a time. Never send rejected content into accepted history.
export function receiveFinding(box, pin, json, quarantine) {
  function reject(reason) {
    quarantine({ reason, json })
    return 'quarantined'
  }
  if (typeof json !== 'string') throw TypeError('Expected wire text')
  let event
  try {
    event = JSON.parse(json, (key, value, { source }) => {
      if (typeof value === 'number' && (!Number.isSafeInteger(value) || source !== String(value)))
        throw TypeError('Noncanonical integer')
      return value
    })
  } catch {
    return reject('invalid JSON or numeric pin')
  }
  if (!exact(event, fields) || event.schemaVersion !== 1 ||
      event.source !== 'iron-bird-review-board' || event.type !== 'finding' ||
      !exact(event.payload, ['text', 'injected'])) return reject('incompatible envelope')
  if (event.projectId !== pin.projectId || event.revision !== pin.revision)
    return reject('wrong project or revision')
  try {
    return box.importOnceJSON(JSON.stringify([event])) ? 'delivered' : 'replay'
  } catch (error) {
    if (error.message.startsWith('Duplicate event:')) return reject('conflicting event ID')
    if (error instanceof TypeError && ['Invalid Black Box event', 'Missing text',
      'Specify injection status'].includes(error.message)) return reject('invalid finding')
    throw error
  }
}
