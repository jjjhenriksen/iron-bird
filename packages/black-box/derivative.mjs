// Trusted caller supplies a project-specific Map of decision IDs to the
// exact text cleared for this audience. Never copy event objects or IDs.
export function exportRationales(box, projectId, approved) {
  if (!(approved instanceof Map)) throw TypeError('Expected approved rationales')
  const pending = new Map(approved)
  const rationales = []
  for (const event of box.replay(projectId)) {
    if (!pending.has(event.id)) continue
    const text = pending.get(event.id)
    if (event.type !== 'decision' || typeof text !== 'string' || text !== event.payload.rationale) {
      throw Error('Approval does not match decision')
    }
    rationales.push(text)
    pending.delete(event.id)
  }
  if (pending.size) throw Error('Approval does not match decision')
  return JSON.stringify({ kind:'decision-rationales', derivative:true, rationales })
}
