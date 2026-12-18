import { isDeepStrictEqual } from 'node:util'
import { reviewDraft } from '../skills/bridge-test-card/review.mjs'
import { holdContract } from '../packages/proof/bridge-hold.mjs'
import { validateEnvelope } from '../packages/core/index.mjs'

// Record a synthetic supervisor hold, not a load measurement or permission.
// A released test needs a separate run record; this plan cannot supply one.
export function heldObservation(card, { supervisor, disposition, instrument, conditions, recordedAt }) {
  const review = reviewDraft(card)
  if (review.gaps.length || !isDeepStrictEqual(card.contract, holdContract))
    throw TypeError('Expected complete pinned bridge draft')
  if (disposition !== 'hold' || ![supervisor, instrument, conditions].every(
    value => typeof value === 'string' && value.trim()) ||
    typeof recordedAt !== 'string' || !Number.isFinite(Date.parse(recordedAt)) ||
    new Date(recordedAt).toISOString() !== recordedAt)
    throw TypeError('Expected documented supervisor hold and UTC ISO timestamp')
  return validateEnvelope({
    schemaVersion: 1, synthetic: true, kind: 'supervisor-hold',
    projectId: holdContract.projectId, revision: holdContract.revision, id: card.id,
    contract: { ...holdContract }, source: card.source, author: card.author,
    plannedAt: card.recordedAt, recordedAt, conditions, instrument, supervisor, disposition,
    authorization: review.authorization, execution: review.execution, result: 'not-run'
  })
}

// Recompute against independently retained inputs, never against embedded pins.
export function reopenHold(json, card, oversight) {
  const expected = heldObservation(card, oversight)
  if (typeof json !== 'string' || !isDeepStrictEqual(JSON.parse(json), expected))
    throw TypeError('Hold handoff mismatch')
  return expected
}
