import { createHash } from 'node:crypto'
import { envelope, nonblank, result } from './records.mjs'

// Synthetic 3x3 grayscale target: one white center pixel on black.
export function verifyMark(contract, current) {
  const { projectId, id, revision, image, criterion } = contract
  envelope(projectId, id, revision)
  envelope(projectId, image.id, image.revision)
  const { source, author, recordedAt, sha256 } = image
  if (contract.schemaVersion !== 1 || criterion !== 'center-mark-v1' || image.id === id ||
      ![source, author, recordedAt, sha256].every(nonblank) ||
      !Number.isFinite(Date.parse(recordedAt)) || new Date(recordedAt).toISOString() !== recordedAt ||
      !/^[a-f0-9]{64}$/.test(sha256)) throw new TypeError('Invalid visual contract')

  const pin = { id:image.id, revision:image.revision }
  const bound = { ...envelope(projectId, id, revision), criterion, dependencies:[pin],
    image:{ ...pin, source, author, recordedAt, sha256 } }
  const expected = { ...envelope(projectId, pin.id, pin.revision), source, author, recordedAt,
    criterion, contractId:id, contractRevision:revision }
  if (!Object.keys(expected).every(key => current?.[key] === expected[key]) ||
      !(current.pixels instanceof Uint8Array) || current.pixels.length !== 9)
    return result(bound, 'blocked', 'Supply the current pinned 3x3 image')

  const pixels = Uint8Array.from(current.pixels)
  if (createHash('sha256').update(pixels).digest('hex') !== sha256)
    return result(bound, 'blocked', 'Image digest mismatch')
  const centered = pixels.every((value, i) => value === (i === 4 ? 255 : 0))
  return centered ? result(bound, 'accepted', 'White center mark on black')
    : result(bound, 'rejected', 'Expected only the center pixel to be white')
}
