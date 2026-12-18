// Host binds the synthetic adapter and dummy value. Give guests only request.
export function sandboxBroker(dummy, lookup) {
  if (typeof dummy !== 'string' || !/^dummy-[a-z0-9-]+$/.test(dummy) ||
      typeof lookup !== 'function') throw TypeError('Expected synthetic service binding')
  const events = []
  function finish(status) {
    events.push(status)
    return { synthetic: true, status }
  }
  async function request(destination, operation) {
    if (destination !== 'fixture:materials' || operation !== 'check-availability')
      return finish('denied')
    try {
      // Never forward guest arguments, service response bodies or exceptions.
      const available = await lookup(dummy)
      if (available === true) return finish('available')
      if (available === false) return finish('unavailable')
    } catch {
      return finish('failed')
    }
    return finish('failed')
  }
  return Object.freeze({ request, audit: () => events.slice() })
}
