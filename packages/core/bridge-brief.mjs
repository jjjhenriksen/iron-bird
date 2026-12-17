// Synthetic CR-003. Keep core standalone; the repository test checks
// these values against Proof. No trade identity or observation is inferred.
export const bridgeBrief = Object.freeze({
  synthetic: true, briefRevision: 1,
  projectId: 'synthetic-stick-bridge', contractId: 'load', revision: 1,
  specimen: 'A', adhesive: 'glue-1', cure: 'cured',
  spanMm: 500, supports: 'simple', placement: 'midspan',
  minimumGrams: 20000, minimumMs: 60000,
  failure: 'loss of support before the required duration',
  uncertainty: 'Use lower bounds in grams and milliseconds for sustained support.',
  massExclusiveGrams: 500, costExclusiveCents: 1500,
  costBasis: 'Itemized materials only, USD cents'
})

// Only the published first brief is pinned here. A fresh revision is
// necessary but not sufficient: changed terms need a matching new pin.
export function validateBridgeBrief(input) {
  const gaps = []
  const record = input && Object.getPrototypeOf(input) === Object.prototype ? input : {}
  for (const [field, expected] of Object.entries(bridgeBrief)) {
    const descriptor = Object.getOwnPropertyDescriptor(record, field)
    if (!descriptor?.enumerable || descriptor.value !== expected) gaps.push(field)
  }
  for (const field of Reflect.ownKeys(record)) {
    if (!Object.hasOwn(bridgeBrief, field)) gaps.push(String(field))
  }
  const duration = Object.getOwnPropertyDescriptor(record, 'minimumMs')?.value
  const revision = Object.getOwnPropertyDescriptor(record, 'briefRevision')?.value
  const needsFreshRevision = Number.isSafeInteger(duration) && duration > 0 &&
    duration !== bridgeBrief.minimumMs &&
    !(Number.isSafeInteger(revision) && revision > bridgeBrief.briefRevision)
  return { synthetic: true, readyForReview: gaps.length === 0, gaps, needsFreshRevision }
}
