const timestamp = value => Number.isSafeInteger(value) && value >= 0

// Metadata only, one synthetic namespace. No storage or deletion capability.
export function previewRetention(rows, asOf) {
  if (!Array.isArray(rows) || !timestamp(asOf)) throw TypeError('Invalid retention snapshot')
  const seen = new Set()
  const eligible = []
  const excluded = { held: 0, unknown: 0, unexpired: 0 }
  for (const row of rows) {
    const { id, expiresAt, legalHold } = row ?? {}
    if (row?.synthetic !== true || !Object.hasOwn(row, 'synthetic') ||
        !Object.hasOwn(row, 'id') || typeof id !== 'string' || !id || id.trim() !== id ||
        seen.has(id)) throw TypeError('Expected unique synthetic records')
    seen.add(id)
    if (legalHold === true) excluded.held++
    else if (!Object.hasOwn(row, 'legalHold') || legalHold !== false ||
             !Object.hasOwn(row, 'expiresAt') || !timestamp(expiresAt)) excluded.unknown++
    else if (expiresAt > asOf) excluded.unexpired++
    else eligible.push(id)
  }
  return { synthetic: true, previewOnly: true, asOf, eligible, excluded }
}
