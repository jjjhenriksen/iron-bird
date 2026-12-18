import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { flight } from '../integration/scenarios.mjs'

const limits = { heapUsed: 16 * 2 ** 20, rss: 64 * 2 ** 20, handles: 0, jobs: 0 }

function cycle() {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'flight-'))
  if (!flight(join(dir.path, 'review.sqlite')).history.exported.length)
    throw Error('Empty replay')
}

async function sample() {
  await setImmediate()
  globalThis.gc()
  const { heapUsed, rss } = process.memoryUsage()
  const handles = process.report.getReport().libuv.filter(h => h.is_active && h.is_referenced).length
  const jobs = process.getActiveResourcesInfo().filter(type => type === 'Timeout').length
  return { heapUsed, rss, handles, jobs }
}

const mode = process.argv[2]
if (!['clean', 'retain'].includes(mode) || !globalThis.gc)
  throw Error('Blocked: use node --expose-gc scripts/resources.mjs clean|retain')

const timers = []
const firstExceeded = {}
const peakGrowth = { heapUsed: 0, rss: 0, handles: 0, jobs: 0 }
try {
  for (let i = 0; i < 10; i++) cycle()
  const baseline = await sample()
  if (baseline.jobs) throw Error('Unexpected warmup jobs')
  for (let i = 1; i <= 100; i++) {
    cycle()
    const job = setTimeout(() => {}, 120_000)
    if (mode === 'retain') timers.push(job)
    else clearTimeout(job)
    const current = await sample()
    for (const key of Object.keys(limits)) {
      const growth = current[key] - baseline[key]
      peakGrowth[key] = Math.max(peakGrowth[key], growth)
      if (growth > limits[key]) firstExceeded[key] ??= i
    }
  }
} finally {
  for (const timer of timers) clearTimeout(timer)
}
if ((await sample()).jobs) throw Error('Incomplete timer cleanup')
const regression = Object.keys(firstExceeded).length > 0
console.log(JSON.stringify({ mode, cycles: 100, peakGrowth, firstExceeded, regression }))
if (regression) process.exitCode = 1
