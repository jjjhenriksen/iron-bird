// Synthetic host contract only. No provider or external account.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { isolatedReview } from './isolated-review.mjs'

const hash = x => createHash('sha256').update(x).digest('hex')
const board = 'iron-bird-review-board'
const worker = 'iron-bird-reviewer'
const route = 'openai/gpt-6-luna'

function fixture(change = () => {}) {
  const llm = {allowedCompletionModels:[route],allowAgentIdOverride:false,
    allowAuthProfileOverride:false,allowModelOverride:false}
  const tools = {deny:['*'],sandbox:{tools:{deny:['*']}},toolSearch:false}
  const role = {tools,utilityModel:{primary:route,fallbacks:[]}}
  const config = {agents:{entries:{[worker]:role},defaults:{models:{[route]:{agentRuntime:{id:'codex'}}}}},
    plugins:{entries:{[board]:{llm}}}}
  const history = []
  const pending = new WeakMap()
  const controller = new AbortController()
  const original = {prompt:'test case',systemPrompt:'test brief',sessionKey:'seat',sessionId:'uuid',runId:'task',
    instanceDigest:hash('original'),facade:Object.freeze({id:'sandbox'}),signal:controller.signal,
    async guard(){ controller.signal.throwIfAborted(); history.push('guard') }}
  const api = {config,reviewCompletionObserver:Object.freeze({available:()=>true,
    take(result) {
      const row = pending.get(result)
      pending.delete(result)
      history.push('consume')
      return row
    }}),
    runtime:{llm:{async complete(input) {
      history.push('complete')
      assert.deepEqual(input,{useUtilityModel:true,systemPrompt:'test brief',
        messages:[{role:'user',content:'test case'}],purpose:'synthetic-checkride-467',
        execution:{mode:'isolated-agent-runtime',timeoutMs:45000},signal:controller.signal})
      const result = {agentId:worker,provider:'openai',model:'gpt-6-luna',text:'synthetic',
        execution:{mode:'isolated-agent-runtime',owner:{kind:'harness',id:'codex'}},
        audit:{sessionKey:original.sessionKey,caller:{id:board}},usage:{outputTokens:1}}
      const row = {result,sessionKey:original.sessionKey,sessionId:original.sessionId,runId:original.runId,
        facade:original.facade,instanceDigest:original.instanceDigest,replyHash:hash('synthetic'),
        provider:'openai',model:'gpt-6-luna',harness:'codex',auth:'subscription',status:'completed',
        fallback:false,ephemeral:true,requests:1,completeCapture:true,
        input:{systemHash:hash('test brief'),userHashes:[hash('test case')],history:[],tools:[],images:[],extraContext:[]},
        requestHash:hash('synthetic native request'),threadId:'thread',turnId:'turn',responseId:'response'}
      pending.set(result,row)
      change({api,controller,llm,result,row,pending})
      return result
    }}}}
  return {api,history,original,llm,role}
}

test('Original result identity and host observation only; no retries or reused native IDs',async()=>{
  const {api,history,original}=fixture()
  const review=isolatedReview(api,worker)
  assert.deepEqual(await review(original),{text:'synthetic',requestHash:hash('synthetic native request')})
  assert.deepEqual(history,['guard','complete','guard','consume','guard'])
  await assert.rejects(review(original))
  assert.equal(history.filter(x=>x==='complete').length,1)
  Object.assign(original,{runId:'task2',sessionId:'uuid2',sessionKey:'seat2'})
  await assert.rejects(review(original))
  assert.equal(history.filter(x=>x==='consume').length,2)
})

test('Missing observer or routing authority mismatch stops before any model call',()=>{
  for(const change of [
    x=>delete x.api.reviewCompletionObserver,
    x=>x.api.reviewCompletionObserver=Object.freeze({available:()=>false,take(){}}),
    x=>x.role.utilityModel.fallbacks.push('other'),
    x=>x.role.tools.toolSearch=true,
    x=>x.llm.allowModelOverride=true,
    x=>x.llm.allowAgentIdOverride=true,
    x=>x.llm.allowAuthProfileOverride=true,
    x=>x.llm.allowedCompletionModels.push('other')
  ]) {
    const x=fixture()
    change(x)
    assert.throws(()=>isolatedReview(x.api,worker))
    assert.deepEqual(x.history,[])
  }
})

test('No SDK echo, substituted evidence, extra context or interrupted observation is sufficient',async()=>{
  const faults=[
    ({pending,result,row})=>{pending.delete(result);result.requestDigest=row.requestHash;result.sandbox=row.facade},
    ({row})=>row.result={...row.result}, ({row})=>row.facade={...row.facade},
    ({result})=>result.usage.outputTokens=0, ({result})=>result.responseModel='other',
    ({result})=>result.audit.sessionKey='peer', ({result})=>result.stopReason='error',
    ({result})=>result.execution.owner.id='other', ({row})=>row.input.userHashes.push('extra'),
    ({row})=>row.input.systemHash=hash('different'), ({row})=>delete row.input.tools,
    ({row})=>row.input.tools.push('read'), ({row})=>row.input.history.push('other'),
    ({row})=>row.input.extraContext.push('managed'), ({controller})=>controller.abort(),
    ({api})=>delete api.reviewCompletionObserver, ({llm})=>llm.allowModelOverride=true,
    ...Object.entries({instanceDigest:hash('replacement'),sessionId:'wrong',runId:'other',sessionKey:'wrong',
      replyHash:hash('other'),auth:'api-key',fallback:true,completeCapture:false,requests:2,ephemeral:false,
      responseId:'',turnId:'thread',requestHash:'',status:'timeout'}).map(([key,value])=>({row})=>row[key]=value)
  ]
  for (const [index,fault] of faults.entries()){
    const {api,original}=fixture(fault)
    await assert.rejects(isolatedReview(api,worker)(original),undefined,'fault '+index)
  }
})

test('Only the pinned native policy may accompany the exact brief and user input',async()=>{
  const pin='70795d16a20d94f7c0859fa5e86b7e434d116e75324b3bb8a3e5a41f7448f215'
  const native=change=>fixture(({row})=>{
    row.input.permissionsHash=pin
    change(row.input)
  })
  const ok=native(()=>{})
  assert.equal((await isolatedReview(ok.api,worker)(ok.original)).text,'synthetic')
  for(const change of [
    x=>x.permissionsHash=hash('another notice'),x=>x.permissionsHash=null,
    x=>x.permissionsHash=undefined,x=>x.systemHash=hash('another brief'),
    x=>x.extraContext.push('another instruction'),x=>x.tools.push('unexpected')
  ]){
    const altered=native(change)
    await assert.rejects(isolatedReview(altered.api,worker)(altered.original))
  }
})
