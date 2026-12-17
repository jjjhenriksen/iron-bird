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
