// Plain prose cases only: whitespace is not significant. Keep case, signs,
// punctuation and units. No semantic similarity or paraphrase detection.
export function normalized(row) {
  const content = row?.content
  if (typeof content !== 'string' || !content.isWellFormed() || !content.trim()) {
    throw new TypeError('Expected nonempty case text')
  }
  return content.normalize('NFC').trim().replace(/\s+/gu, ' ')
}

export function checkHoldout(tuning, heldOut) {
  if (!Array.isArray(tuning) || !Array.isArray(heldOut) || !heldOut.length) {
    throw new TypeError('Expected tuning and nonempty held-out arrays')
  }
  const seen = new Set(Array.from(tuning, normalized))
  for (const row of heldOut) {
    if (seen.has(normalized(row))) throw new Error('Held-out case overlaps tuning content')
  }
  return { checked: heldOut.length }
}

// A trusted map defines the full population and the grouping unit.
export function auditGroupSplit(groupByRow, training, test) {
  if (!(groupByRow instanceof Map)) throw new TypeError('Expected row directory')
  const seen = new Set()
  function groups(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new TypeError('Expected nonempty partition')
    const labels = new Set()
    for (const row of rows) {
      const group = groupByRow.get(row)
      for (const id of [row, group]) {
        if (typeof id !== 'string' || !id || id.trim() !== id || !id.isWellFormed() ||
            id.normalize('NFC') !== id || id.includes('\0')) throw new TypeError('Invalid row or group')
      }
      if (seen.has(row)) throw new TypeError('Repeated row')
      seen.add(row)
      labels.add(group)
    }
    return labels
  }
  const trainGroups = groups(training)
  const testGroups = groups(test)
  if (seen.size !== groupByRow.size) throw new TypeError('Incomplete split')
  const sharedGroups = trainGroups.intersection(testGroups).size
  return { trainingRows:training.length, testRows:test.length,
    trainingGroups:trainGroups.size, testGroups:testGroups.size, sharedGroups }
}
