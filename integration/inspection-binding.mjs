import { isDeepStrictEqual } from 'node:util'
import { inspect, inspectionContract } from '../packages/proof/inspection.mjs'

// The caller resolves criterion, expectedContract and any previousResult from
// trusted current scope, never from the submitted observation or Proof claim.
// Only CR-002 absolute dimensional deviation with an inclusive maximum is supported.
export function bindInspection({ criterion, expectedContract, contract, observation, previousResult } = {}) {
  if (!criterion || !expectedContract || !contract || !observation)
    throw TypeError('CR-002 handoff requires criterion, trusted contract, submitted contract and observation')
  const canonical = inspectionContract(expectedContract.projectId, expectedContract.revision, expectedContract)
  if (!isDeepStrictEqual(canonical, expectedContract))
    throw TypeError('Noncanonical trusted CR-002 contract')
  for (const key of ['schemaVersion', 'projectId', 'id', 'revision', 'unit']) {
    if (criterion[key] !== canonical[key]) throw TypeError('CR-002 criterion mismatch: ' + key)
  }
  // Exact supported quantity label, not a parser for arbitrary requirement prose.
  if (criterion.quantity !== 'absolute ' + canonical.dimension + ' deviation from ' + canonical.nominal + ' mm' ||
      criterion.condition !== canonical.conditions)
    throw TypeError('CR-002 criterion quantity or condition mismatch')
  if (criterion.comparator !== '<=' || criterion.limit !== canonical.tolerance)
    throw TypeError('CR-002 criterion requires matching inclusive tolerance')
  const snapshot = structuredClone(observation)
  if (typeof criterion.method !== 'string' || !criterion.method.trim() ||
      snapshot.method !== criterion.method)
    throw TypeError('CR-002 inspection method missing or mismatched')
  if (!isDeepStrictEqual(contract, canonical)) {
    const mismatch = Object.keys(canonical).find(key => !isDeepStrictEqual(contract[key], canonical[key]))
    throw TypeError('CR-002 submitted contract mismatch: ' + (mismatch ?? 'unexpected fields'))
  }
  if (previousResult !== undefined) {
    const prior = bindInspection({ criterion, expectedContract, contract: previousResult?.contract,
      observation: previousResult?.observation }).proof
    for (const key of ['schemaVersion', 'projectId', 'revision', 'contractId', 'contractRevision',
      'dependencies', 'status', 'interval', 'allowed', 'unit', 'needsObservation']) {
      if (!isDeepStrictEqual(previousResult[key], prior[key]))
        throw TypeError('CR-002 previous result mismatch: ' + key)
    }
  }
  const proof = inspect(canonical, snapshot, previousResult)
  if (proof.status === 'blocked') throw TypeError('CR-002 handoff refused: ' + proof.reason)
  return { criterion: structuredClone(criterion), proof }
}
