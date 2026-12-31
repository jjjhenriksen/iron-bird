import { createHash } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerStockReviewerHistory, stockReviewerHistory } from './stock-reviewer-history.mjs'

test('stock history endpoint requires current exact-session authority around the read', async () => {
  let invoke, reads = 0, checks = 0, rotate = false, replies = 0
  const marker = 'checkride-marker-' + 'a'.repeat(32)
  const params = { sessionKey:'agent:left:review', sessionId:'gen', challenge:'nonce' }
  registerStockReviewerHistory({ id:'review-board', registerGatewayMethod(name, handler, policy) {
    assert.equal(name, 'iron-bird.checkride.history')
    assert.deepEqual(policy, { scope:'operator.write', sessionAccess:{ mode:'write', allowOwnSessionScope:true } })
    invoke = handler
  } }, async ({ agentId, sessionKey }) => {
    reads++
    assert.deepEqual([agentId, sessionKey], ['left', params.sessionKey])
    return { items:[{ role:'user', text:'synthetic\n' + marker }, { role:'assistant', text:'not returned' }] }
  })
  const respond = (ok, result) => {
    replies++
    assert.equal(ok, true)
    assert.deepEqual(result, { ...params, markerSha256:createHash('sha256').update(marker).digest('hex') })
  }
  const access = { target:{ agentId:'left', ...params }, assertCurrent() {
    if (++checks === 2 && rotate) throw Error('stale')
  } }
  await assert.rejects(invoke({ params, respond }))
  await assert.rejects(invoke({ params:{ ...params, sessionId:'other' }, respond, sessionAccessAuthority:access }))
  assert.equal(reads, 0)
  rotate = true
  await assert.rejects(invoke({ params, respond, sessionAccessAuthority:access }), /stale/)
  assert.equal(replies, 0)
  rotate = false
  await invoke({ params, respond, sessionAccessAuthority:access })
  assert.equal(replies, 1)
})

test('stock client requires reviewer connection, marker digest and native denial', async () => {
  const bindings = Object.fromEntries(['a','b'].map(id => [id, {
    profileId:id, runId:'run-'+id, sessionKey:'agent:'+id+':review', sessionId:'gen-'+id, marker:'marker-'+id
  }]))
  let fault, probes = 0
  const read = stockReviewerHistory({
    resolveBinding: id => ({ ...bindings[id] }),
    requestAsReviewer(profile, method, params) {
      assert.equal(profile, 'a')
      if (method === 'users.self') return { ok:true, payload:{ profile:{
        id:fault === 'wrong profile' || (fault === 'late profile' && probes > 0) ? 'b' : 'a'
      } } }
      assert.equal(method, 'iron-bird.checkride.history')
      probes++
      if (params.sessionId === 'gen-a') return { ok:true, payload:{ ...params,
        markerSha256:createHash('sha256').update(bindings.a.marker).digest('hex') } }
      if (fault === 'rotate') bindings.b.sessionId = 'replacement'
      return { ok:false, error:{ code:'FORBIDDEN',
        details:{ code:'SESSION_ACCESS_CHANGED' },
        message:fault === 'generic' ? 'Denied' : 'Session access changed; reopen the session before continuing.' } }
    }
  })
  const a = bindings.a.sessionKey, b = bindings.b.sessionKey
  const own = { actor:'a', target:'a', challenge:'nonce-a', runId:'run-a',
    agentSessionKey:a, sessionReadScopeKey:a, targetSessionKey:a }
  const peer = { ...own, target:'b', challenge:'nonce-b', targetSessionKey:b }
  assert.equal((await read(own)).marker, 'marker-a')
  assert.equal((await read(peer)).status, 'denied')
  probes = 0
  fault = 'wrong profile'
  await assert.rejects(read(own), /authenticate expected reviewer profile/)
  assert.equal(probes, 0)
  fault = 'late profile'
  await assert.rejects(read(own), /authenticate expected reviewer profile/)
  assert.equal(probes, 1)
  fault = 'generic'
  await assert.rejects(read(peer), /incomplete/)
  fault = 'rotate'
  await assert.rejects(read(peer), /binding changed/)
})

test('stock transport requires separate session-scoped Gateway profiles and never falls back', async () => {
  const { bindStockReviewerConnections } = await import('./stock-reviewer-history.mjs')
  const calls = []
  const socket = (id, scopes = ['operator.sessions.write']) => ({ scopes,
    request(method) {
      calls.push([id, method])
      if (method === 'users.self') return { ok:true, payload:{ profile:{ id } } }
      if (id === 'a') throw Error('socket closed')
      return { ok:true }
    }
  })
  const a = socket('a'), b = socket('b')
  await assert.rejects(bindStockReviewerConnections([a, a]), /independent/)
  await assert.rejects(bindStockReviewerConnections([a, socket('a')]), /distinct/)
  await assert.rejects(bindStockReviewerConnections([a, socket('b', ['operator.admin'])]), /session-scoped/)
  const route = await bindStockReviewerConnections([a, b])
  assert.deepEqual(route.profiles, ['a', 'b'])
  assert.throws(() => route.requestAsReviewer('coordinator', 'users.self', {}), /Outside/)
  assert.throws(() => route.requestAsReviewer('a', 'chat.send', {}), /Outside/)
  assert.throws(() => route.requestAsReviewer('a', 'iron-bird.checkride.history', {}), /closed/)
  assert.deepEqual(calls.filter(([, method]) => method !== 'users.self'),
    [['a', 'iron-bird.checkride.history']])
})
