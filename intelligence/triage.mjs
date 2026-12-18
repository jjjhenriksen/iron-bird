import { createProjectCheckride } from '../packages/checkride/index.mjs'

// Coordinator only. Keep finding text intact for subsequent challenges.
export function triageBoard(spec, roster) {
  const { board } = createProjectCheckride(spec, roster)
  const tags = new Map()
  function seal(sessionId, rows, receipt) {
    const pending = rows.map(({ id, text, requirement, position }) => {
      if (typeof requirement !== 'string' || !requirement || requirement.trim() !== requirement ||
          !['met', 'unmet', 'uncertain'].includes(position))
        throw TypeError('Expected requirement and position')
      return { id, text, requirement, position }
    })
    board.seal(sessionId, pending, receipt)
    for (const { id, requirement, position } of pending) tags.set(id, { requirement, position })
  }

  function reveal() {
    const events = board.reveal() // Throws before any projection unless every seat sealed.
    const groups = new Map()
    for (const { id, actor, payload } of events) {
      if (payload.injected) continue
      const { requirement, position } = tags.get(id)
      if (!groups.has(requirement)) groups.set(requirement, [])
      groups.get(requirement).push({ id, actor, position, text: payload.text })
    }
    const disputes = []
    for (const [requirement, findings] of groups) {
      const positions = new Set(findings.map(row => row.position))
      if (positions.has('met') && positions.has('unmet'))
        disputes.push({ requirement, findings, status: 'human review required' })
    }
    const { projectId, revision, checkrideId } = board.sessions[0]
    return { summary: { synthetic: true, projectId, revision, checkrideId, disputes }, board }
  }

  return Object.freeze({ sessions: board.sessions, seal, reveal, withdraw: board.withdraw })
}
