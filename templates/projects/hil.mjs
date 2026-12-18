// Synthetic worked example only; no authorization or live side effects.
export function review({ bench, controller, injection, observation } = {}) {
  if (bench !== 'V1' || controller !== 'C2') return 'rerun'
  if (!injection) return 'planned, not run'
  if (injection.fault !== 'dropout' || !Number.isSafeInteger(injection.ms) ||
      injection.ms < 0 || typeof injection.run !== 'string' || !injection.run.trim())
    return 'rerun'
  if (!observation) return 'injected, unobserved: rerun'
  if (observation.run !== injection.run || observation.output !== 'shutdown' ||
      !Number.isSafeInteger(observation.ms) || observation.ms < injection.ms)
    return 'rerun'
  return observation.ms - injection.ms <= 50 ? 'simulated criterion met' : 'late: rerun'
}
