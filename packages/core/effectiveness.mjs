import { isDeepStrictEqual } from 'node:util'

const named = value => typeof value === 'string' && value.trim().length > 0
const sequence = value => Number.isSafeInteger(value) && value > 0

// One trusted synthetic register and a shared chronological sequence.
export function assessEffectiveness(register, action, inspection) {
  const { id, failureId, serial, rootCause, correction, prevention, completedAt } = action
  if (![id, failureId, rootCause, correction, prevention].every(named))
    throw TypeError('Incomplete corrective action')
  const { projectId, designId, designRevision, records } = register.state(serial)
  const failure = records.find(row => row.id === failureId)
  if (!failure) throw Error('Unknown failure for this serial')
  const scope = { projectId, designId, designRevision, serial, failureId,
    characteristic: failure.characteristic, revision: failure.revision }
  if (!isDeepStrictEqual(action.scope, scope)) throw Error('Action scope mismatch')
  const pin = { id, scope, rootCause, correction, prevention, completedAt }
  const open = reason => ({ synthetic: true, status: 'open', action: pin, reason })
  if (!sequence(completedAt)) return open('Completion required')
  if (!inspection) return open('Follow-up inspection required')
  if (!named(inspection.id) || [id, failureId].includes(inspection.id) ||
      !isDeepStrictEqual(inspection.action, pin))
    return open('Inspection does not match this action')
  if (!sequence(inspection.observedAt) || inspection.observedAt <= completedAt)
    return open('Inspection must follow completion')
  if (inspection.outcome !== 'pass') return open('Effectiveness not demonstrated')
  return { synthetic: true, status: 'closed', action: pin,
    inspectionId: inspection.id, observedAt: inspection.observedAt, outcome: 'pass' }
}
