import { createHash } from 'node:crypto'
import { createCheckride, triggers } from '../packages/checkride/index.mjs'
import { collect } from './bridge.mjs'

// Synthetic coordinator only. Policy and snapshot come from the trusted caller.
export async function dispatchReview(spec, policy, signals, snapshot, run, deliveries) {
  const { reasons, depth } = triggers(signals, policy.threshold)
  if (!reasons.length) return { skipped: true }
  if (typeof run !== 'function') throw Error('Missing host')
  if (typeof snapshot !== 'string' || !snapshot.trim() || !snapshot.isWellFormed()) {
    throw Error('Invalid snapshot')
  }
  const pin = createHash('sha256').update(snapshot).digest('hex')
  if ('pin' in policy && policy.pin !== pin) throw Error('Snapshot mismatch')
  const board = createCheckride(spec, { ...policy, pin })
  if (deliveries && reasons.includes('pr')) {
    const key = JSON.stringify([spec.projectId, spec.id, spec.revision])
    if (deliveries.has(key)) {
      if (deliveries.get(key) !== pin) throw Error('PR revision has conflicting snapshot')
      return { skipped:true, duplicate:true }
    }
    // Reserve after validation but before any host call, including reentrant runs.
    // A lost response does not establish that the host never started.
    deliveries.set(key, pin)
  }
  return collect(board, snapshot, task => run({ ...task, depth, reasons: [...reasons] }))
}
