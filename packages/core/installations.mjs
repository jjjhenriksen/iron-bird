// One assembly, one common nonnegative integer clock. Intervals are
// [installedAt, removedAt); explicit null means still installed.
// A gap means no recorded occupant, not proof of physical absence.
export function specimenAt(history, slot, at) {
  const id = s => typeof s === 'string' && s.length > 0 && s === s.trim()
  const tick = n => Number.isSafeInteger(n) && n >= 0
  if (!Array.isArray(history) || !id(slot) || !tick(at)) throw new TypeError('Invalid installation query')
  const ends = new Map()
  let result = null
  for (const row of history) {
    if (!id(row?.slot) || !id(row.specimenId) || !tick(row.installedAt) ||
        !(row.removedAt === null || (tick(row.removedAt) && row.removedAt > row.installedAt))) {
      throw new TypeError('Invalid installation interval')
    }
  }
  for (const row of history.toSorted((a, b) => a.installedAt - b.installedAt)) {
    const end = row.removedAt ?? Infinity
    if (row.installedAt < (ends.get(row.slot) ?? 0)) throw new RangeError('Overlapping slot occupancy')
    ends.set(row.slot, end)
    if (row.slot === slot && row.installedAt <= at && at < end) result = row.specimenId
  }
  return result
}
