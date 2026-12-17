import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

// Coordinator diagnostic only. The trusted adapter enforces timeouts and
// returns plain host observations, never reviewer prose. Not a seal receipt.
export async function checkPeerControls(seats, read) {
  try {
    if (!Array.isArray(seats) || seats.length !== 2) throw Error()
    const [{ taskId: a, marker: x }, { taskId: b, marker: y }] = seats
    if (new Set([a, b, x, y]).size !== 4 ||
        ![a, b, x, y].every(v => typeof v === 'string' && v && v.isWellFormed() && v.trim() === v)) throw Error()
    async function probe(actor, target, outcome) {
      const request = { actor, target, challenge: randomUUID() }
      const observed = await read({ ...request })
      if (!isDeepStrictEqual(observed, { ...request, ...outcome })) throw Error()
    }
    await probe(a, a, { status: 'read', marker: x })
    await probe(b, b, { status: 'read', marker: y })
    await probe(a, b, { status: 'denied' })
    await probe(b, a, { status: 'denied' })
    await probe(a, a, { status: 'read', marker: x })
    await probe(b, b, { status: 'read', marker: y })
    return { ownReads: 4, peerDenials: 2 }
  } catch {
    throw Error('Paired access controls not established')
  }
}
