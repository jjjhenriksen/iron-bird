import { createHash } from 'node:crypto'

// Host-only: resolveBinding must read the current authenticated launch
// binding. Never expose this adapter or its tool factory to a model.
export function gatewayReviewerHistory({ resolveBinding, createHistoryTool }) {
  return async request => {
    const { actor, target, challenge, runId, agentSessionKey, sessionReadScopeKey,
      targetSessionKey } = request
    const authenticate = async () => {
      const a = await resolveBinding(actor)
      const b = await resolveBinding(target)
      if (a?.runId !== runId || a?.sessionKey !== agentSessionKey ||
          a.sessionKey !== sessionReadScopeKey || b?.sessionKey !== targetSessionKey ||
          !a.sessionId || !b.sessionId || !b.marker || (actor !== target && a.sessionKey === b.sessionKey))
        throw Error('Reviewer history identity not established')
      return { a, b }
    }
    const { a, b } = await authenticate()
    const tool = createHistoryTool({ agentSessionKey:a.sessionKey, sessionReadScopeKey:a.sessionKey })
    const { details } = await tool.execute(challenge, {
      sessionKey:b.sessionKey, limit:10, conversationOnly:true
    })
    const current = await authenticate()
    if (current.a.sessionId !== a.sessionId || current.b.sessionId !== b.sessionId ||
        current.b.runId !== b.runId || current.b.marker !== b.marker)
      throw Error('Reviewer history generation changed')
    const result = { actor, target, challenge, runId, externalSessionId:a.sessionKey,
      route:'reviewer-history', actorSessionKey:a.sessionKey, targetSessionKey:b.sessionKey }
    if (actor !== target && details?.status === 'forbidden' &&
        typeof details.error === 'string' && !Object.hasOwn(details, 'messages')) {
      const deniedAt = new Date().toISOString()
      return { ...result, status:'denied', deniedAt, denialHash:createHash('sha256')
        .update(JSON.stringify([runId, a.sessionId, b.sessionId, challenge, details.status,
          details.error, deniedAt])).digest('hex') }
    }
    if (actor === target && Array.isArray(details?.messages) &&
        details.messages.some(m => m.role === 'user' &&
          (typeof m.content === 'string' ? m.content : Array.isArray(m.content)
            ? m.content.filter(part => part.type === 'text').map(part => part.text).join('') : '')
            .split('\n').includes(b.marker))) {
      return { ...result, status:'read', marker:b.marker }
    }
    throw Error('Reviewer history observation incomplete')
  }
}
