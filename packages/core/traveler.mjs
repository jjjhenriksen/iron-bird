import { isDeepStrictEqual } from 'node:util'
import { diffConfiguration } from './configuration-diff.mjs'

// Synthetic release declaration only. The caller supplies the current release pin.
export function traveler(designs, pin) {
  const { baseline } = diffConfiguration(designs, pin, pin)
  const { status, components, operations } = JSON.parse(designs.read(pin).text)
  if (status !== 'released') throw Error('Released baseline required')
  const pins = {}
  for (const role of ['drawing', 'material', 'tolerance']) {
    const matches = components.filter(row => row.role === role)
    if (matches.length !== 1) throw Error('Expected one ' + role + ' pin')
    const [{ id, revision }] = matches
    pins[role] = { id, revision }
  }
  if (!Array.isArray(operations) || !operations.length ||
      !operations.every(text => typeof text === 'string' && text.trim()))
    throw Error('Expected ordered operations')
  return { synthetic: true, baseline, pins,
    steps: operations.map((text, i) => ({ sequence: i + 1, text })) }
}

export function checkTraveler(designs, saved, current) {
  if (!isDeepStrictEqual(saved, traveler(designs, saved.baseline)))
    throw Error('Traveler differs from pinned baseline')
  const next = traveler(designs, current)
  if (isDeepStrictEqual(saved.baseline, next.baseline)) return { status: 'current' }
  const { changes } = diffConfiguration(designs, saved.baseline, current)
  return { status: 'stale', changes, replacement: next.baseline }
}
