import { checkSeatFiles } from '../integration/seat-files.mjs'
import { qualifySeparation } from './separation.mjs'
import { measureInputs } from './model-input.mjs'

async function controls(check) {
  try {
    return { status: 'observed', ...await check() }
  } catch {
    return { status: 'blocked' }
  }
}

// Independent synthetic samples, not a joined run, authentication or seal.
// Files use six recorded spawnSync results in AA BB AB BA AA BB order.
// History uses a fixture responder to echo fresh challenges, never host RPC.
export async function reviewerBoundaries({ files, history, inputs } = {}) {
  const openShellFiles = await controls(() => {
    const { a, b, samples } = files
    if (!Array.isArray(samples) || samples.length !== 6) throw Error()
    let index = 0
    return checkSeatFiles(a, b, (actor, [, path]) => {
      const row = samples[index++]
      if (row.actor !== actor || row.path !== path || row.sealed !== false) throw Error()
      return row.result
    })
  })
  const gatewayHistory = await controls(() => qualifySeparation(
    history.pin, history.seats, async (request, signal) => {
      const { route, ...reply } = await history.read(request, signal)
      if (route !== 'reviewer-history') throw Error()
      return reply
    }, history.timeoutMs))
  return { evidence: 'synthetic', openShellFiles, gatewayHistory, modelInput: measureInputs(inputs) }
}
