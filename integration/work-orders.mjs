// One in-process coordinator. The trusted launcher resolves immutable order
// IDs and checks current authorization. Cancellation cannot stop a started run.
export function workOrders(launch) {
  if (typeof launch !== 'function') throw new TypeError('Expected launcher')
  const seen = new Set()
  const pending = new Set()
  return {
    enqueue(id) {
      if (typeof id !== 'string' || !id || id.trim() !== id || seen.has(id)) {
        throw new TypeError('Expected fresh order ID')
      }
      seen.add(id)
      pending.add(id)
    },
    cancel(id) {
      return pending.delete(id)
    },
    async dequeue() {
      const next = pending.values().next()
      if (next.done) return null
      // Consume before yielding control. A thrown error is not proof of non-launch.
      pending.delete(next.value)
      await launch(next.value)
      return next.value
    },
  }
}
