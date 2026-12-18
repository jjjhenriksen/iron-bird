import { createHash } from 'node:crypto'
import { createProjectCheckride } from '../packages/checkride/index.mjs'

// Coordinator only. Keep finding text intact for subsequent challenges.
export function triageBoard(spec, roster) {
  const { board } = createProjectCheckride(spec, roster)
  function seal(sessionId, rows, receipt) {
    const pending = rows.map(({ id, text, requirement, position }) =>
      ({ id, text, triage: { requirement, position } }))
    board.seal(sessionId, pending, receipt)
  }

  function reveal() {
    const events = board.reveal() // Throws before any projection unless every seat sealed.
    const { projectId, revision, checkrideId } = board.sessions[0]
    const context = { projectId, revision, checkrideId }
    const receipt = Object.freeze({ ...context, digest: pin(context, JSON.stringify(events)) })
    return { summary: summarize(context, events), board, receipt }
  }

  return Object.freeze({ sessions: board.sessions, seal, reveal, withdraw: board.withdraw })
}

function pin({ projectId, revision, checkrideId }, archive) {
  const bytes = JSON.stringify(['triage-v1', projectId, revision, checkrideId, archive])
  return createHash('sha256').update(bytes).digest('hex')
}

// Caller supplies a trusted reveal receipt, never one from the archive.
export function replayTriage({ projectId, revision, checkrideId, digest }, archive) {
  const context = { projectId, revision, checkrideId }
  if (typeof projectId !== 'string' || typeof checkrideId !== 'string' ||
      !(typeof revision === 'string' || Number.isSafeInteger(revision)) ||
      typeof archive !== 'string' || pin(context, archive) !== digest)
    throw Error('Triage receipt mismatch')
  return summarize(context, JSON.parse(archive))
}

function summarize(context, events) {
  const groups = new Map()
  for (const { id, actor, payload } of events) {
    if (payload.injected) continue
    const { requirement, position } = payload.triage
    if (!groups.has(requirement)) groups.set(requirement, [])
    groups.get(requirement).push({ id, actor, position, text: payload.text })
  }
  const disputes = []
  for (const [requirement, findings] of groups) {
    const met = new Set(), unmet = new Set()
    for (const { actor, position } of findings) {
      if (position === 'met') met.add(actor)
      if (position === 'unmet') unmet.add(actor)
    }
    if (!met.size || !unmet.size) continue
    const within = [...met].some(actor => unmet.has(actor))
    const across = !within || met.size > 1 || unmet.size > 1
    const conflictScope = within ? (across ? 'both' : 'within-seat') : 'across-seats'
    disputes.push({ requirement, findings, conflictScope, status: 'human review required' })
  }
  return { synthetic: true, ...context, disputes }
}
