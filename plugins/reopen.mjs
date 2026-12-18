import { validateEnvelope } from '../packages/core/index.mjs'
import { discoverPlugins } from './registry.mjs'
import { loadCompatible } from './contracts.mjs'

function check(sheet, evidence) {
  validateEnvelope(sheet)
  validateEnvelope(evidence)
  if (['projectId', 'id', 'revision'].some(k => sheet[k] !== evidence[k]) ||
      !Array.isArray(evidence.results) || !evidence.results.length)
    throw TypeError('Expected results for this sheet revision')
  return evidence
}

export function reopenCalculation(json, root, load) {
  const { sheet, evidence, pluginId, contract } = JSON.parse(json)
  check(sheet, evidence)
  const saved = { sheet: structuredClone(sheet), evidence, pluginId, contract }
  const disabled = reason => ({ saved, reason, recompute: null })
  let registry
  try {
    registry = discoverPlugins(root)
  } catch (error) {
    return disabled('Registry unavailable: ' + error.message)
  }
  if (!registry.has(pluginId)) return disabled('Missing calculator')
  try {
    // Negotiate without executing code. Check discovery again at point of use.
    loadCompatible(registry, pluginId, [contract], () => true)
  } catch (error) {
    return disabled('Unavailable contract: ' + error.message)
  }
  function recompute() {
    const calculate = loadCompatible(discoverPlugins(root), pluginId, [contract], load)
    return check(sheet, calculate(structuredClone(sheet)))
  }
  return { saved, reason: null, recompute }
}
