import { checkInspectionClaim, inspect, inspectionDemo } from './inspection.mjs'

function acceptance(contract, observation) {
  const { schemaVersion, source, author, recordedAt, ...quote } = observation
  return { quote, contractId: contract.id, contractRevision: contract.revision, verdict: 'accepted' }
}

function finding(contract, observation, claim, previous) {
  const result = inspect(contract, observation, previous)
  return { claim, observation, interval: result.interval ?? null, allowed: result.allowed ?? null,
    ...checkInspectionClaim(contract, observation, claim, previous) }
}

// Synthetic replay, not new measurements. A retained quote is never a source.
export function counterfactualDemo() {
  const { before, after } = inspectionDemo()
  const { contract, observation: first } = before
  const second = after.observation
  const initialClaim = acceptance(contract, first)
  const repeatClaim = acceptance(contract, second)

  function snapshot(stage, reading, claim = repeatClaim) {
    return structuredClone({ stage,
      dependent: finding(contract, reading, claim, before),
      unaffected: finding(contract, first, initialClaim)
    })
  }

  // Separate alternative reading: even an exact quote cannot rescue this verdict.
  const conflict = { ...second, id: 'inspection-conflict', value: 10.08 }
  return {
    original: snapshot('original', second),
    removed: snapshot('removed', null),
    restored: snapshot('restored', second),
    contradictory: snapshot('contradictory', conflict, acceptance(contract, conflict))
  }
}
