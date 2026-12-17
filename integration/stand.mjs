import { createHash } from 'node:crypto'

function fields(record, keys) {
  if (!record || Object.getPrototypeOf(record) !== Object.prototype ||
      Object.keys(record).length !== keys.length) throw Error('Invalid Test Stand record')
  return keys.map(key => {
    const value = record[key]
    if (!Object.hasOwn(record, key) || typeof value !== 'string' ||
        !value || value.trim() !== value || !value.isWellFormed()) throw Error('Invalid ' + key)
    return value
  })
}

// Only a plan fingerprint. Neither an authorization nor a run signature.
export function planDigest(plan) {
  const values = fields(plan, ['project', 'revision', 'procedure', 'inputDigest'])
  if (!/^[a-f0-9]{64}$/.test(values[3])) throw Error('Invalid input digest')
  return createHash('sha256').update(JSON.stringify(['test-stand/v1', ...values])).digest('hex')
}

// Local record comparison only. Never execute a procedure or resolve a reference.
export function inspectRun(plan, authorization, receipt) {
  const digest = planDigest(plan)
  if (authorization === undefined) {
    if (receipt !== undefined) throw Error('Missing authorization reference')
    return { planDigest: digest, state: 'planned', result: null }
  }
  const [approved, ref] = fields(authorization, ['planDigest', 'authorizationRef'])
  if (approved !== digest) throw Error('Authorization plan mismatch')
  const scope = { planDigest: digest, authorizationRef: ref }
  if (receipt === undefined) return { ...scope, state: 'authorization-referenced', result: null }
  const [executed, cited, runId, resultRef] = fields(receipt,
    ['planDigest', 'authorizationRef', 'runId', 'resultRef'])
  if (executed !== digest || cited !== ref) throw Error('Run receipt mismatch')
  return { ...scope, state: 'receipt-recorded', result: { runId, resultRef, status: 'unverified' } }
}
