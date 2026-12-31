import test from 'node:test'
import assert from 'node:assert/strict'
import { gatewayReviewerHistory } from './gateway-reviewer-history.mjs'

test('history adapter binds native self-scope and refuses ambiguous results', async () => {
  const seats = {
    a:{ runId:'run-a', sessionId:'gen-a', sessionKey:'agent:a:review', marker:'marker-a' },
    b:{ runId:'run-b', sessionId:'gen-b', sessionKey:'agent:b:review', marker:'marker-b' }
  }
  const own = { actor:'a', target:'a', challenge:'challenge', runId:'run-a',
    agentSessionKey:seats.a.sessionKey, sessionReadScopeKey:seats.a.sessionKey,
    targetSessionKey:seats.a.sessionKey }
  const peer = { ...own, target:'b', targetSessionKey:seats.b.sessionKey }
  let details, rotate = false
  const read = gatewayReviewerHistory({
    resolveBinding: id => ({ ...seats[id] }),
    createHistoryTool(opts) {
      assert.deepEqual(opts, { agentSessionKey:seats.a.sessionKey, sessionReadScopeKey:seats.a.sessionKey })
      return { execute(challenge, args) {
        assert.equal(challenge, 'challenge')
        assert.equal(args.conversationOnly, true)
        if (rotate) seats.a.sessionId = 'new-generation'
        return { details }
      } }
    }
  })
  details = { messages:[{ role:'user', content:'snapshot\nmarker-a' }] }
  assert.equal((await read(own)).status, 'read')
  await assert.rejects(read(peer))
  details = { status:'forbidden', error:'Access denied' }
  assert.equal((await read(peer)).status, 'denied')
  details = { status:'not_found', error:'Missing transcript' }
  await assert.rejects(read(peer))
  details = { status:'forbidden', error:'Access denied' }
  rotate = true
  await assert.rejects(read(peer), /generation changed/)
})
