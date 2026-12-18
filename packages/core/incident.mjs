import { specimenAt } from './installations.mjs'
import { diffConfiguration } from './configuration-diff.mjs'

// One synthetic assembly history, on a shared integer clock.
export function incidentConfiguration(designs, history, slot, at) {
  const query = { synthetic: true, slot, at }
  let specimenId
  try {
    specimenId = specimenAt(history, slot, at)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return { ...query, status: 'unresolved', reason: 'overlapping history' }
  }
  if (specimenId === null)
    return { ...query, status: 'unresolved', reason: 'no recorded occupant' }

  // A specimen can return to the same slot under a different revision.
  const row = history.find(item => item.slot === slot && item.installedAt <= at &&
    (item.removedAt === null || at < item.removedAt))
  const { serial, design, installedAt, removedAt } = row
  if (!Number.isSafeInteger(serial) || serial < 0) throw TypeError('Invalid serial')
  const { baseline } = diffConfiguration(designs, design, design)
  const { components } = JSON.parse(designs.read(baseline).text)
  return { ...query, status: 'resolved', specimenId, serial, installedAt, removedAt,
    baseline, components: components.map(({ id, revision }) => ({ id, revision })) }
}
