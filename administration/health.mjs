const dependencies = ['storage', 'provider', 'sandbox']

async function check(probes, name, timeoutMs) {
  let timer
  try {
    if (!Object.hasOwn(probes, name)) return 'unconfigured'
    const probe = probes[name]
    if (probe == null) return 'unconfigured'
    if (typeof probe !== 'function') return 'unavailable'
    const deadline = new Promise(resolve => {
      timer = setTimeout(() => resolve(false), timeoutMs)
    })
    const result = await Promise.race([probe(), deadline])
    return result === true ? 'healthy' : 'unavailable'
  } catch {
    // Neither exception messages nor raw probe output belong in the report.
    return 'unavailable'
  } finally {
    clearTimeout(timer)
  }
}

export async function adminHealth(probes = {}, timeoutMs = 1000) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000)
    throw TypeError('Invalid health check timeout')
  const states = await Promise.all(dependencies.map(name => check(probes, name, timeoutMs)))
  return { synthetic: true, healthy: states.every(state => state === 'healthy'),
    dependencies: Object.fromEntries(dependencies.map((name, i) => [name, states[i]])) }
}
