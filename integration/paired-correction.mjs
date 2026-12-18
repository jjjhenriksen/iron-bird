import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { memoryProvider, openBlackBox } from '../packages/black-box/index.mjs'
import { checkArchivedFlightHandoff } from './handoff.mjs'
import { verifyPairedManifest } from './paired-manifest.mjs'

function requireMatch(ok) {
  if (!ok) throw Error('Inconsistent paired correction')
}

function committed(text, expected) {
  requireMatch(typeof text === 'string' && text.isWellFormed() &&
    createHash('sha256').update(text).digest('hex') === expected)
  const value = JSON.parse(text)
  requireMatch(JSON.stringify(value) === text)
  return value
}

// Retain expectedSha256 independently of all three compact JSON strings.
// link = { pairedSha256, fullSha256, pins }; archive is the reopened project export.
// Inconsistent commitments throw. Preserve Proof's blocked/failed vs passed distinction.
export function verifyPairedCorrection(expectedSha256, link, manifest, archive) {
  const { pairedSha256, fullSha256, pins } = committed(link, expectedSha256)
  const events = committed(archive, fullSha256)
  requireMatch(Array.isArray(events) && events.length > 3)
  const review = verifyPairedManifest(pairedSha256, manifest, JSON.stringify(events.slice(0, -3)))

  // Compare both assigned reviewers, including seats without findings.
  // Exact IDs only: the host must resolve aliases before assigning roles.
  const team = new Set([pins.student, pins.implementer, pins.runner])
  if (JSON.parse(manifest).tasks.some(task => team.has(task.reviewerId))) {
    const correction = { mode: 'synthetic', status: 'blocked', reason: 'Reviewer cannot direct, implement or rerun correction' }
    return { mode: 'synthetic', authenticated: false, status: correction.status, review, correction }
  }

  // Derive the trace from the same bytes, never from a second caller-supplied packet.
  const box = openBlackBox({ provider: memoryProvider() })
  try {
    box.importJSON(archive)
    const trace = box.trace(pins.projectId, 'duration')
    requireMatch(isDeepStrictEqual(trace.events.slice(-3), events.slice(-3)))
    const correction = checkArchivedFlightHandoff(trace, pins)
    return { mode: 'synthetic', authenticated: false, status: correction.status, review, correction }
  } finally { box.close() }
}
