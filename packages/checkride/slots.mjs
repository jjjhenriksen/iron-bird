// Single coordinator, trusted canonical tenant and job IDs. No host enforcement.
// Retry deferred jobs explicitly. Only the original lease can release its slot.
export function reviewerSlots(limit) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw RangeError('Invalid slot limit')
  const tenants = new Map()
  return function acquire(tenant, job) {
    for (const key of [tenant, job]) {
      if (typeof key !== 'string' || !key.trim() || key !== key.trim()) throw TypeError('Invalid slot key')
    }
    const active = tenants.get(tenant) ?? new Map()
    if (active.has(job)) return { status: 'active' }
    if (active.size >= limit) return { status: 'deferred' }
    const lease = Symbol()
    active.set(job, lease)
    tenants.set(tenant, active)
    return {
      status: 'admitted',
      complete() {
        if (active.get(job) !== lease) return false
        active.delete(job)
        if (!active.size) tenants.delete(tenant)
        return true
      }
    }
  }
}
