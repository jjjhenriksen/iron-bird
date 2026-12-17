import { createHash } from 'node:crypto'
import { createCheckride, triggers } from '../packages/checkride/index.mjs'
import { collect } from './bridge.mjs'

// Synthetic coordinator only. Policy and snapshot come from the trusted caller.
export async function dispatchReview(spec, policy, signals, snapshot, run) {
  const { reasons, depth } = triggers(signals, policy.threshold)
  if (!reasons.length) return { skipped: true }
  if (typeof run !== 'function') throw Error('Missing host')
  const pin = createHash('sha256').update(snapshot).digest('hex')
  if ('pin' in policy && policy.pin !== pin) throw Error('Snapshot mismatch')
  const board = createCheckride(spec, { ...policy, pin })
  return collect(board, snapshot, task => run({ ...task, depth, reasons: [...reasons] }))
}
