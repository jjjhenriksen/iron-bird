import { validateEnvelope } from './index.mjs'

// Trusted caller supplies a currently approved waiver and UTC epoch milliseconds.
// Evaluate applicability only. Never modify the finding or grant release authority.
export function waiverApplies(failure, waiver, at) {
  validateEnvelope(failure)
  validateEnvelope(waiver)
  const { startsAt, expiresAt } = waiver
  if (![startsAt, expiresAt, at].every(Number.isSafeInteger) || startsAt >= expiresAt) {
    throw new TypeError('Invalid waiver time')
  }
  return failure.status === 'failed' && waiver.approved === true &&
    waiver.projectId === failure.projectId && waiver.failureId === failure.id &&
    waiver.failureRevision === failure.revision && startsAt <= at && at < expiresAt
}
