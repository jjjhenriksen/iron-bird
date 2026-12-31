// #467: Simulated host, SDK, owner, transport and sessions. Real packaged
// board, signed store program, six in-attempt reads and SQLite journal.
import test from 'node:test'
import {createRequire} from 'node:module'
import {createHash,randomUUID} from 'node:crypto'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempDisposableSync,mkdirSync,writeFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {openBlackBox} from '../packages/black-box/index.mjs'
import {flightReviewSnapshot} from '../integration/flight-review.mjs'

const sha=x=>createHash('sha256').update(x).digest('hex')

const repo=new URL('..',import.meta.url)
const snapshot=JSON.stringify(flightReviewSnapshot('synthetic-flight'))
const pin='41ef098faf172b04b12c2f42da267fac30bc945a550c4168d1e0498f36094507'
const projectId='synthetic-flight', scope='CR-001', revision=1, required=['systems','safety']
assert.equal(sha(snapshot),pin)
assert.equal(Buffer.byteLength(snapshot),562)
const openssl=['/usr/bin/openssl','/opt/homebrew/opt/openssl@3/bin/openssl','/usr/local/opt/openssl@3/bin/openssl']
 .find(p=>spawnSync(p,['version']).stdout?.toString().startsWith('OpenSSL 3.'))
assert.ok(openssl)

async function exercise(fault) {
  using temp=mkdtempDisposableSync(join(tmpdir(),'ib-flight-'))
  const dir=temp.path, root=join(dir,'artifact')
  const mod=join(dir,'node_modules/openclaw')
  mkdirSync(mod,{recursive:true})
  writeFileSync(join(mod,'package.json'),JSON.stringify({exports:{
    './plugin-sdk/plugin-entry':'./entry.mjs','./plugin-sdk/sandbox':'./sandbox.cjs'}}))
  writeFileSync(join(mod,'entry.mjs'),'export const definePluginEntry = x => x')
  writeFileSync(join(mod,'sandbox.cjs'),'module.exports = {}')
  execFileSync(process.execPath,['plugins/review-board/build.mjs',root,'--qualification'],{cwd:repo})
  const {default:entry,prepareFlightReview}=await import(join(root,'index.mjs'))
  const checkrideId=randomUUID(), verifier='sim-verifier'
  const policy={projectId,scope,revision,pin,required,minimum:2,allowPlanning:true,allowLaunch:true,sharedReviewer:true,connected:true}
  const backend='iron-bird-review', worker='iron-bird-reviewer'
  const sandbox={mode:'all',scope:'session',workspaceAccess:'none',backend}
  const config={agents:{entries:{[worker]:{model:{primary:'ib467/fixture',fallbacks:[]},sandbox,
   tools:{deny:['*'],sandbox:{tools:{deny:['*']}}}}}},plugins:{entries:{openshell:{config:{mode:'remote',autoProviders:false}},
   'iron-bird-review-board':{hooks:{allowConversationAccess:true}}}}}
  const active=new Map(),sessions=new Map(),holders=new Map(),ops=[]
  const manager={describeRuntime:({entry})=>({running:active.has(entry.containerName),configLabelMatch:true}),
   removeRuntime(){assert.fail('unbound delete')}}
  let factory
  const lifecycles=[], tools=[], hooks=[]
  function emit(type,event,ctx) {for(const [name,fn] of hooks) if(name===type) fn(event,ctx)}
  const sdk={registerSandboxBackend(id,spec){assert.equal(id,backend);factory=spec.factory;return ()=>{factory=null}},
   getSandboxBackendFactory:()=>factory,getSandboxBackendManager:()=>manager,
   runPluginCommandWithTimeout:({argv})=>active.has(argv.at(-3))?{code:0,stdout:'{}',stderr:''}:{code:1,stdout:'',stderr:'sandbox not found'},
   requireSandboxBackendFactory:()=>()=>({id:'openshell',mode:'remote',configLabel:'openclaw',runtimeId:'sim-'+randomUUID(),
   runShellCommand(){assert.fail('unbound command')}})}
  function exact(h,b){
   const x=active.get(b.name)
   assert.equal(x.handle,h)
   for(const key of ['ticket','generation','instanceId','sessionKey','scopeKey'])assert.equal(b[key],x[key])
  }
  let execute, open=0, sent=0, checked=0
  const owner={inspectCurrent(facade){
    const r=active.get(facade.runtimeId)
    if(fault==='rotation' && checked>0) return {...r,generation:'2'}
    return r
   },assertAvailable:()=>true,
   createForHandle(handle,req){
    assert.ok(!active.has(req.name))
    const record={...req,handle,instanceId:randomUUID(),generation:'1',created:true}
    mkdirSync(join(dir,req.name))
    active.set(req.name,record)
    return record
   },
   commandExact(h,b,cmd){
    exact(h,b)
    const [,op]=JSON.parse(cmd.stdin)
    ops.push(op)
    if(['stage','sign','decide'].includes(op))assert.equal(open,2)
    if(op==='decide')checked++
    if(fault==='timeout' && op==='decide') throw Error('Synthetic timeout')
    const script=cmd.script.replace('"/tmp/iron-bird-','"./iron-bird-').replace('"/usr/bin/openssl"',JSON.stringify(openssl))
    const {stdout,stderr,status:code}=spawnSync('/bin/sh',['-c',script],{cwd:join(dir,b.name),input:cmd.stdin,timeout:3000,env:{PATH:'/usr/bin:/bin'}})
    return {...b,output:{stdout,stderr,code}}
   },
   removeExact(h,b){
    if(fault==='late'){
      const runId=sessions.get(b.sessionKey).runId
      emit('subagent_ended',{runId,targetSessionKey:'different',targetKind:'subagent',outcome:'ok'},{})
    }
    exact(h,b);assert.deepEqual(readdirSync(join(dir,b.name)),[]);active.delete(b.name);return {...b,removed:true}},
   confirmAbsent:b=>!active.has(b.name)}
  Object.assign(createRequire(import.meta.url)(join(mod,'sandbox.cjs')),sdk)
  const runtime={sandbox:{resolveWorkspaceAuthority:()=>({sandboxed:true,workspaceAccess:'none'})},state:{resolveStateDir:()=>dir},agent:{session:{getSessionEntryAsync:({sessionKey})=>sessions.get(sessionKey)}},
   subagent:{
    async run({sessionKey,message,extraSystemPrompt,disableTools,deliver}){
     const packet=JSON.parse(message.split('\n')[1])
     assert.equal(disableTools,true);assert.equal(deliver,false)
     assert.equal(packet.snapshot,snapshot);assert.equal(packet.pin,pin)
     assert.ok(!message.includes('Remove +1 day'))
     const fac=await factory({sessionKey,scopeKey:sessionKey+':workspace:'+sha('/lab').slice(0,32),
      cfg:{...sandbox,tools:{deny:['*']}},agentWorkspaceDir:'/lab',assertRuntimeCurrent(){}})
     const {runtimeId:name}=fac, entry=active.get(name)
     assert.equal(fac,entry.facade)
     const {ticket,scopeKey,instanceId,generation}=entry
     const runId=randomUUID(),sessionId=randomUUID(),id=packet.reviewerId
     const route={provider:'ib467',model:'fixture',harness:'ib467'}
     sessions.set(sessionKey,{sessionId,runId,pluginOwnerId:'iron-bird-review-board',lifecycleRevision:'1'})
     const p={sessionKey,sessionId,runId,provider:route.provider,modelId:route.model,agentHarnessId:route.harness,
       agentId:worker,prompt:message,extraSystemPrompt:extraSystemPrompt+'\n\nTool and file actions are disabled by runtime policy. If asked to edit files or use tools, say tools are disabled by policy.',
       pluginHarnessToolPolicyRestricted:true,toolsAllow:[],promptMode:'minimal',
       sandbox:{backend:fac,enabled:true,backendId:backend,runtimeId:name,sessionKey,workspaceAccess:'none'},
       hostCapabilities:{assertActive(){assert.equal(active.get(name),entry)}}}
     if(id==='safety'){
      if(fault==='copy')p.sandbox.backend={...fac}
      if(fault==='input')p.prompt+='x'
      if(fault==='fallback')p.fallbackActive=true
      if(fault==='history')p.runtimeContextFragments=[{}]
      if(fault==='tools')p.toolsAllow=['read']
      if(fault==='route')route.provider='other'
     }
     open++
     const done=execute(p,async payload=>{
       const sentBody=JSON.parse(payload)
       assert.deepEqual(sentBody,{model:'fixture',messages:[{role:'system',content:p.extraSystemPrompt},
        {role:'user',content:message}],tools:[],stream:false})
       sent++
       return {digest:fault==='wire' && id==='safety'?sha('other'):sha(payload),
        text:'Synthetic result from '+id+'\n'+message.split('\n').at(-1)}
     }).then(text=>({text}),()=>({error:true})).finally(()=>open--)
     holders.set(runId,{sessionKey,done,id})
     return {sessionKey,runId,runtime:route}
    },
    async waitForRun({runId}){
     const {sessionKey,done,id}=holders.get(runId)
     const reply=await done
     if(reply.error)return {runId,sessionKey,status:'error'}
     emit('subagent_ended',{runId,targetSessionKey:sessionKey,targetKind:'subagent',outcome:'ok'},{})
     return {runId,sessionKey,status:'ok',terminalReply:{disposition:'visible',
       text:(fault==='terminal' && id==='safety'?'changed ':'')+reply.text}}
    },
    getCurrentExecution({sessionKey,sessionId,taskRunId}){
     const row=sessions.get(sessionKey)
     assert.equal(row.runId,taskRunId);assert.equal(row.sessionId,sessionId)
     return {runId:row.runId,generation:1}
    }}}

  const api={config,runtime,pluginConfig:policy,registrationMode:'full',reviewInstanceOwner:owner,
   lifecycle:{registerRuntimeLifecycle(x){lifecycles.push(x)}},on:(name,fn)=>hooks.push([name,fn]),
   registerTool:t=>tools.push(t)}
  const ctx={senderIsOwner:true,requesterProfile:{id:'sim-student'},agentId:'main',
   sessionId:'original',sessionKey:'test-owner',workspaceDir:'/lab'}
  const invoke=(action,args,context=ctx)=>tools.map(t=>typeof t==='function'?t(context):t)
   .find(t=>t.name==='iron_bird_review_'+action).execute('synthetic',args)
  const input={schemaVersion:1,id:checkrideId,projectId,revision,pin,scope,
   reviewers:required.map(id=>({id,kind:'agent'}))}
  const args={...input,snapshot}
  if(fault==='late-producer'){
    let ready=false, calls=0
    const route='openai/gpt-6-luna'
    config.agents.defaults={models:{[route]:{agentRuntime:{id:'codex'}}}}
    config.agents.entries[worker].utilityModel={primary:route,fallbacks:[]}
    config.agents.entries[worker].tools.toolSearch=false
    config.plugins.entries['iron-bird-review-board'].llm={allowAgentIdOverride:false,allowAuthProfileOverride:false,
      allowModelOverride:false,allowedCompletionModels:[route]}
    runtime.llm={async complete(){calls++;throw Error('unreachable')}}
    const observer=Object.freeze({version:1,available(){if(ready==='retired')throw Error('retired');return ready},take(){}})
    api.reviewCompletionObserver=observer
    prepareFlightReview(api,checkrideId,{owner,harness:'ib467',transport:'isolated',install(fn){execute=fn}})
    entry.register(api)
    const blocked={status:'blocked',stage:'native-request-receipt'}
    const plan=async()=> (await invoke('plan',input)).details.connection
    assert.deepEqual(await plan(),blocked)
    ready=true
    assert.deepEqual(await plan(),{status:'available'})
    for(const state of [false,'retired','replacement']){
      ready=state
      if(state==='replacement')api.reviewCompletionObserver=Object.freeze({...observer,available:()=>true})
      const result=await invoke('launch',args)
      assert.equal(result.isError,true)
      assert.deepEqual(result.details.connection,blocked)
      assert.deepEqual(await plan(),blocked)
    }
    assert.equal(calls,0)
    assert.equal(sessions.size,0)
    assert.equal(ops.length,0)
    assert.equal(readdirSync(dir).includes('iron-bird-checkrides'),false)
    for(const life of lifecycles.toReversed())await life.dispose()
    return
  }
  const finish=prepareFlightReview(api,checkrideId,{owner,harness:'ib467',install(fn){execute=fn}})
  assert.throws(()=>prepareFlightReview(api,checkrideId))
  assert.throws(()=>entry.register({...api}))
  const wrong={...api,pluginConfig:{...policy,pin:sha('other')}}
  prepareFlightReview(wrong,checkrideId)
  assert.throws(()=>entry.register(wrong))
  entry.register(api)
  const plan=await invoke('plan',input)
  assert.doesNotMatch(JSON.stringify(plan),/Remove \+1 day|injected/)
  assert.equal(plan.details.status,'planned')
  assert.throws(()=>finish('none',()=>{}))
  await assert.rejects(invoke('launch',{...args,id:'other'}))
  await assert.rejects(invoke('launch',{...args,injected:[]}))
  await assert.rejects(invoke('launch',{...args,snapshot:snapshot+' '}))
  await assert.rejects(invoke('launch',args,{...ctx,senderIsOwner:false}))
  assert.equal(sessions.size,0)
  const result=await invoke('launch',args)
  const details=result.details.connection
  assert.equal(sessions.size,2)
  assert.equal(active.size,0)
  assert.deepEqual(readdirSync(join(dir,'iron-bird-review-leases')),[])
  const journals=join(dir,'iron-bird-checkrides')
  const files=readdirSync(journals).filter(x=>x.endsWith('.sqlite'))
  assert.equal(files.length,1)
  const journalPath=join(journals,files[0])
  const shutdown=async()=>{for(const item of lifecycles.toReversed())await item.dispose()}
  assert.equal(open,0)
  if(fault){
    assert.equal(details.status,'blocked')
    assert.equal(details.findings,undefined)
    assert.throws(()=>finish('none',()=>{}))
    if(fault==='terminal')assert.equal(checked,6)
    if(fault==='rotation')assert.equal(checked,1)
    if(['copy','tools','history','fallback','input','route'].includes(fault))assert.ok(sent<=1)
  }else{
    assert.equal(sent,2)
    assert.equal(checked,6)
    assert.equal(details.status,'revealed')
    assert.equal(details.liveQualified,false)
    assert.equal(details.ownReads,4)
    assert.equal(details.peerDenials,2)
    assert.deepEqual(details.findings.map(x=>x.text),required.map(id=>'Synthetic result from '+id))
    const challenge={checkrideId,projectId,revision,findingId:'label',reason:'Check the local dates.'}
    await assert.rejects(invoke('challenge',challenge,{...ctx,sessionId:'other'}))
    assert.ok((await invoke('challenge',challenge)).details.eventId)
  }
  await shutdown()
  const box=openBlackBox({path:journalPath})
  try{assert.deepEqual(box.replay(projectId).map(e=>e.type),fault?[]:['finding','finding','finding','challenge'])}
  finally{box.close()}
}
test('Active flight: both original attempts perform the reads before either terminal, original board accepts challenge',()=>exercise())
for(const fault of ['copy','tools','history','fallback','input','route','wire','rotation','timeout','terminal','late']){
  test('Active flight withholds both findings: '+fault,()=>exercise(fault))
}

test('Reserved setup refuses changed scope or name without creating a store',async()=>{
 const {registerReviewBackend}=await import('./review-backend.mjs')
 const backend='iron-bird-review',agent='iron-bird-reviewer',sessionKey='agent:'+agent+':subagent:'+randomUUID()
 const sandbox={backend,mode:'all',scope:'session',workspaceAccess:'none',tools:{deny:['*']}}
 const api={config:{plugins:{entries:{openshell:{config:{mode:'remote',autoProviders:false,command:'test',from:'test'}}}},
  agents:{entries:{[agent]:{sandbox,tools:{deny:['*'],sandbox:{tools:{deny:['*']}}}}}}}}
 let registered,starts=0
 const sdk={getSandboxBackendFactory(){},registerSandboxBackend(id,spec){registered=spec;return ()=>{}},
   requireSandboxBackendFactory(){starts++;throw Error('stock factory not permitted')}}
 const reserved=Object.freeze({reserve:()=> 'ib-1111111111111111',describeRuntime:()=>{throw Error()}})
 registerReviewBackend(api,sdk,()=>{starts++;throw Error()}, {},reserved)
 const p={sessionKey,agentWorkspaceDir:'/lab',scopeKey:sessionKey+':workspace:'+sha('/lab').slice(0,32),
  cfg:sandbox,assertRuntimeCurrent(){}}
 const runtimeId=registered.reserveRuntimeId(p)
 assert.throws(()=>registered.reserveRuntimeId(p))
 await assert.rejects(registered.factory({...p,runtimeId:'ib-2222222222222222'}))
 await assert.rejects(registered.factory({...p,runtimeId,scopeKey:'other'}))
 assert.equal(starts,0)
})

test('Late receipt producer is checked at plan and checked again before launch',()=>exercise('late-producer'))
