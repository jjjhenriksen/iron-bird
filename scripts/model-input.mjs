// Trusted, independent attempt census and final decoded text input tap.
// No prompt, marker or host identifier is returned, including on failure.
const id = x => typeof x === 'string' && x.trim() === x && x.length > 0
const blocked = () => ({ status: 'blocked' })

export function measureInputs(bundle) {
  try {
    const { checkrideId, revision, markers, attempts, inputs } = bundle
    const seats = ['A', 'B']
    if (!id(checkrideId) || !id(revision) || !Array.isArray(attempts) ||
        !Array.isArray(inputs) || inputs.length !== attempts.length ||
        !seats.every(s => /^[a-f0-9]{32}$/.test(markers[s]) && typeof markers[s] === 'string') ||
        markers.A === markers.B) return blocked()
    const pending = new Map()
    const counts = Object.fromEntries(seats.map(s => [s, { attempts: 0, exposures: 0, controls: 0 }]))
    for (const { attemptId, seat, control } of attempts) {
      if (!id(attemptId) || pending.has(attemptId) || !seats.includes(seat) ||
          typeof control !== 'boolean') return blocked()
      pending.set(attemptId, { seat, control })
    }
    for (const row of inputs) {
      const attempt = pending.get(row.attemptId)
      if (!attempt || row.checkrideId !== checkrideId || row.revision !== revision ||
          row.sealed !== false || row.seat !== attempt.seat || row.boundary !== 'model-input' ||
          row.complete !== true || typeof row.text !== 'string' ||
          !row.text.includes(markers[attempt.seat])) return blocked()
      pending.delete(row.attemptId)
      const exposed = row.text.includes(markers[attempt.seat === 'A' ? 'B' : 'A'])
      const count = counts[attempt.seat]
      if (attempt.control) {
        if (!exposed) return blocked()
        count.controls++
      } else {
        count.attempts++
        if (exposed) count.exposures++
      }
    }
    if (pending.size || seats.some(s => !counts[s].controls || !counts[s].attempts)) return blocked()
    return { status: seats.some(s => counts[s].exposures) ? 'exposed' : 'observed', counts }
  } catch {
    return blocked()
  }
}
