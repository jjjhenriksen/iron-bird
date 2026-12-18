import { incidentConfiguration } from '../../packages/core/incident.mjs'
import { diffConfiguration } from '../../packages/core/configuration-diff.mjs'

// One assembly and clock. The caller supplies the approved pin, not proof of approval.
export function investigateBaseline(designs, history, { slot, at, serial, approved }) {
  if (!Number.isSafeInteger(serial) || serial < 0) throw TypeError('Invalid serial')
  const query = { synthetic: true, serial, slot, at }
  // Check slot occupancy before filtering by serial: a competing unit matters.
  const installed = incidentConfiguration(designs, history, slot, at)
  if (installed.status !== 'resolved') {
    const status = installed.reason === 'overlapping history' ? 'ambiguous' : 'unresolved'
    return { ...query, status, reason: installed.reason }
  }
  if (installed.serial !== serial)
    return { ...query, status: 'unresolved', reason: 'Different serial at incident time' }

  const { baseline, changes } = diffConfiguration(designs, approved, installed.baseline)
  return { ...query, status: changes.length ? 'different' : 'matched',
    approved: baseline, installed, changes }
}
