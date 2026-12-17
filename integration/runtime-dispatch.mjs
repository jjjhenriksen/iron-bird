import { KeyObject, verify } from 'node:crypto'
import { dispatchReview } from './dispatch.mjs'

// In-process capability only. The trusted coordinator provisions both the
// runner and its pinned public key, never a planner, reviewer or response.
// Host signs UTF-8 JSON.stringify(['iron-bird/isolation/v1', taskId, payload])
// where payload is the exact bridge receipt JSON string including findings.
// The host must derive evidence from its own isolation controls and audit log.
export function createRuntimeDispatch({ run, publicKey } = {}) {
  if (typeof run !== 'function' || !(publicKey instanceof KeyObject) ||
      publicKey.type !== 'public' || publicKey.asymmetricKeyType !== 'ed25519') {
    throw Error('Trusted runner and Ed25519 public key required')
  }

  async function authenticatedRun(task) {
    const { taskId } = task
    try {
      const { payload, signature } = await run(task)
      if (typeof payload !== 'string' || typeof signature !== 'string' ||
          !/^[a-f0-9]{128}$/.test(signature)) throw Error()
      const message = JSON.stringify(['iron-bird/isolation/v1', taskId, payload])
      if (!verify(null, Buffer.from(message), publicKey, Buffer.from(signature, 'hex'))) throw Error()
      return JSON.parse(payload)
    } catch {
      // Never forward runner diagnostics, raw identifiers or unverified JSON.
      throw Error('Host isolation receipt unavailable or unauthenticated')
    }
  }

  const deliveries = new Map()
  return (spec, policy, signals, snapshot) =>
    dispatchReview(spec, policy, signals, snapshot, authenticatedRun, deliveries)
}
