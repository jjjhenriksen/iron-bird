import { createHash } from 'node:crypto'

// Register only in the disposable qualification plugin. The Gateway, not
// caller-supplied reviewer metadata, authorizes access to the requested session.
export function registerStockReviewerHistory(api, readPage) {
  api.registerGatewayMethod('iron-bird.checkride.history', async ({
    params, respond, sessionAccessAuthority: access
  }) => {
    const { sessionKey, sessionId, challenge } = params ?? {}
    if (!access || ![sessionKey, sessionId, challenge].every(v =>
      typeof v === 'string' && v.length > 0 && v.length <= 256 && v.isWellFormed()) ||
      access.target.sessionKey !== sessionKey || access.target.sessionId !== sessionId) {
      throw Error('Checkride history binding is missing or stale')
    }
    access.assertCurrent()
    const page = await readPage({
      agentId: access.target.agentId, sessionKey, limit: 16,
      sourceDomain: 'iron-bird-checkride', pluginId: api.id
    })
    access.assertCurrent()
    const markers = page.items.flatMap(item =>
      item.role === 'user' && item.truncated !== true && typeof item.text === 'string'
        ? item.text.split('\n').filter(line => /^checkride-marker-[a-f0-9]{32}$/.test(line))
        : [])
    if (markers.length !== 1) throw Error('Checkride history marker missing or ambiguous')
    const markerSha256 = createHash('sha256').update(markers[0]).digest('hex')
    respond(true, { challenge, sessionKey, sessionId, markerSha256 })
  }, { scope: 'operator.write', sessionAccess: { mode: 'write', allowOwnSessionScope: true } })
}

// requestAsReviewer must use the provisioned, independently authenticated
// connection for this profile, with no reconnect or fallback during a probe.
// It returns each native RPC envelope unchanged.
export function stockReviewerHistory({ resolveBinding, requestAsReviewer }) {
  const hash = text => createHash('sha256').update(text).digest('hex')
  return async ({ actor, target, challenge, runId, agentSessionKey,
    sessionReadScopeKey, targetSessionKey }) => {
    const snapshot = async id => {
      const b = await resolveBinding(id)
      if (!b || ![b.profileId, b.runId, b.sessionKey, b.sessionId, b.marker].every(
        v => typeof v === 'string' && v.length > 0)) throw Error('Missing reviewer binding')
      return { profileId:b.profileId, runId:b.runId, sessionKey:b.sessionKey,
        sessionId:b.sessionId, marker:b.marker }
    }
    const a = await snapshot(actor), b = await snapshot(target)
    if (a.runId !== runId || a.sessionKey !== agentSessionKey ||
        a.sessionKey !== sessionReadScopeKey || b.sessionKey !== targetSessionKey ||
        (actor !== target && (a.profileId === b.profileId || a.sessionKey === b.sessionKey)))
      throw Error('Unbound stock reviewer')
    const params = { sessionKey:b.sessionKey, sessionId:b.sessionId, challenge }
    const assertProfile = async () => {
      const self = await requestAsReviewer(a.profileId, 'users.self', {})
      if (self?.ok !== true || self.payload?.profile?.id !== a.profileId)
        throw Error('Stock Gateway did not authenticate expected reviewer profile')
    }
    await assertProfile()
    const result = await requestAsReviewer(a.profileId, 'iron-bird.checkride.history', params)
    await assertProfile()
    if (JSON.stringify(a) !== JSON.stringify(await snapshot(actor)) ||
        JSON.stringify(b) !== JSON.stringify(await snapshot(target)))
      throw Error('Reviewer binding changed during stock history request')
    const base = { actor, target, challenge, runId, externalSessionId:a.sessionKey,
      route:'reviewer-history', actorSessionKey:a.sessionKey, targetSessionKey:b.sessionKey }
    if (actor === target && result?.ok === true &&
        Object.entries(params).every(([k, v]) => result.payload?.[k] === v) &&
        result.payload.markerSha256 === hash(b.marker))
      return { ...base, status:'read', marker:b.marker }
    if (actor !== target && result?.ok === false && result.payload === undefined &&
        result.error?.code === 'FORBIDDEN' && result.error.details?.code === 'SESSION_ACCESS_CHANGED' &&
        result.error.message === 'Session access changed; reopen the session before continuing.') {
      const deniedAt = new Date().toISOString()
      return { ...base, status:'denied', deniedAt,
        denialHash:hash(JSON.stringify([a.profileId, runId, a.sessionId, b.sessionId, challenge, deniedAt])) }
    }
    throw Error('Stock reviewer history observation incomplete')
  }
}

// Construct once from two already admitted sockets. Each request function must
// remain tied to its original WebSocket; a disconnect terminates the run.
export async function bindStockReviewerConnections(connections) {
  if (!Array.isArray(connections) || connections.length !== 2 ||
      connections.some(socket => typeof socket?.request !== 'function') ||
      connections[0] === connections[1])
    throw Error('Expected two independent reviewer connections')
  const route = new Map()
  for (const socket of connections) {
    const request = socket.request.bind(socket)
    const scopes = socket.scopes
    if (!Array.isArray(scopes) || scopes.length !== 1 || scopes[0] !== 'operator.sessions.write')
      throw Error('Expected session-scoped reviewer connection')
    const result = await request('users.self', {})
    const profile = result?.payload?.profile?.id
    if (result?.ok !== true || typeof profile !== 'string' || !profile.trim() || route.has(profile))
      throw Error('Reviewer connections did not resolve to distinct Gateway profiles')
    route.set(profile, request)
  }
  return Object.freeze({
    profiles:Object.freeze([...route.keys()]),
    requestAsReviewer(profile, method, params) {
      const request = route.get(profile)
      if (!request || !['users.self', 'iron-bird.checkride.history'].includes(method))
        throw Error('Outside bound reviewer route')
      return request(method, params)
    }
  })
}
