import { fork } from 'node:child_process'
import { once } from 'node:events'

export function score(samples) {
  if (samples.length !== 31 || !Array.from(samples).every(s =>
    Number.isFinite(s?.ms) && s.ms >= 0 && typeof s.ok === 'boolean'))
    throw Error('Blocked: incomplete timing evidence')
  const cold = samples[0].ms
  const warm = samples.slice(1).map(s => s.ms).sort((a, b) => a - b)
  const p50 = warm[14]
  const p95 = warm[28]
  const failures = samples.filter(s => !s.ok).length
  return { cold, p50, p95, failures,
    regression: failures > 0 || cold > 1000 || p50 > 50 || p95 > 100 }
}

async function measure(delayed) {
  const samples = []
  const start = performance.now()
  const worker = fork(new URL('./latency-worker.mjs', import.meta.url))
  const exit = once(worker, 'exit').then(() => { throw Error('Blocked: worker stopped') })
  const timeout = setTimeout(() => worker.kill('SIGKILL'), 30_000)
  try {
    for (let id = 0; id <= 30; id++) {
      const reply = once(worker, 'message')
      const before = id === 0 ? start : performance.now()
      worker.send({ id, delay: delayed && id >= 29 })
      const [result] = await Promise.race([reply, exit])
      const ms = performance.now() - before
      if (result.id !== id) throw Error('Blocked: out-of-order response')
      const packet = result.packet
      const ok = packet?.projectId === 'synthetic-flight' && packet.history?.exported?.length > 0
      samples.push({ ms, ok })
    }
    return score(samples)
  } finally {
    clearTimeout(timeout)
    if (worker.connected) worker.disconnect()
  }
}

if (import.meta.main) {
  if (Number(process.versions.node.split('.')[0]) !== 24) throw Error('Blocked: requires Node 24')
  const baseline = await measure(false)
  const delayed = await measure(true)
  console.log(JSON.stringify({ unit: 'ms', warmPerArm: 30, baseline, delayed }))
  if (baseline.regression || delayed.failures || !delayed.regression || delayed.p95 <= 100)
    process.exitCode = 1
}
