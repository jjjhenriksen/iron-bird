// Public tool path, synthetic Gateway, reviewers, lifetime owner and roles.
// Real packaged plugin, signed stores, independent calculation and SQLite.
import test from 'node:test'
import {createRequire} from 'node:module'
import {createHash,randomUUID} from 'node:crypto'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempDisposableSync,mkdirSync,writeFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {openBlackBox} from '../packages/black-box/index.mjs'
import {checkFlightReview,flightRerunInputs,flightReviewSnapshot} from '../integration/flight-review.mjs'
import {verifyFlight,flightContract} from '../packages/proof/flight.mjs'

const sha=x=>createHash('sha256').update(x).digest('hex')
const hash=x=>sha(JSON.stringify(x))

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
  const config={agents:{entries:{[worker]:{model:{primary:'fixture/only',fallbacks:[]},sandbox,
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
  const owner={assertAvailable:()=>true,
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
    if(fault==='timeout' && op==='decide') throw Error('Synthetic timeout')
    const script=cmd.script.replace('"/tmp/iron-bird-','"./iron-bird-').replace('"/usr/bin/openssl"',JSON.stringify(openssl))
    const {stdout,stderr,status:code}=spawnSync('/bin/sh',['-c',script],{cwd:join(dir,b.name),input:cmd.stdin,timeout:3000,env:{PATH:'/usr/bin:/bin'}})
    return {...b,output:{stdout,stderr,code}}
   },
   removeExact(h,b){exact(h,b);assert.deepEqual(readdirSync(join(dir,b.name)),[]);active.delete(b.name);return {...b,removed:true}},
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
     const context={runId,sessionId,sessionKey,agentId:worker,sandboxed:true}
     const event={sessionId,runId,prompt:message,systemPrompt:extraSystemPrompt,tools:[],historyMessages:[],imagesCount:0,
      provider:'fixture',model:'only',freshWorkspaceEvidence:{sessionKey,sessionId,runId,carrierDigest:null,
      runtimeDigest:hash([backend,name]),instanceDigest:hash(['ib33/instance',ticket,name,scopeKey,sessionKey,instanceId,generation])}}
     sessions.set(sessionKey,{sessionId,runId,pluginOwnerId:'iron-bird-review-board',lifecycleRevision:'1'})
     holders.set(runId,{sessionKey,id,tail:message.split('\n').at(-1)})
     emit('llm_input',event,context)
     return {sessionKey,runId}
    },
    waitForRun({runId}){
     const {sessionKey,id,tail}=holders.get(runId)
     emit('subagent_ended',{runId,targetSessionKey:sessionKey,targetKind:'subagent',outcome:'ok'},{})
     const text=id==='systems'?'Elapsed minutes ignore offsets for case A.':'Check date labels against local dates.'
     return {runId,sessionKey,status:'ok',terminalReply:{disposition:'visible',text:text+'\n'+tail}}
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
  const finish=prepareFlightReview(api,checkrideId)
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
  if(fault==='timeout') {
   assert.equal(details.status,'blocked')
   assert.equal(details.findings,undefined)
   assert.throws(()=>finish('none',()=>{}))
   await shutdown()
   const box=openBlackBox({path:journalPath})
   try {assert.deepEqual(box.replay(projectId),[])} finally {box.close()}
   return
  }
  assert.equal(details.status,'revealed')
  assert.equal(details.ownReads,4)
  assert.equal(details.peerDenials,2)
  assert.equal(ops.filter(x=>x==='decide').length,6)
  assert.equal(details.findings.length,2)
  assert.deepEqual(details.exercise,{id:'label',text:'Remove +1 day',injected:true})
  assert.doesNotMatch(JSON.stringify(result),/instanceDigest|ticketHash|denialHash|sim-student|sessionKey/)
  const [duration,peer]=details.findings
  assert.equal(duration.reviewer,'systems')
  assert.equal(duration.text,'Elapsed minutes ignore offsets for case A.')
  assert.equal(peer.reviewer,'safety')
  const packet=JSON.parse(snapshot), [a]=packet.contract.cases
  const ask=c=>invoke('challenge',{projectId,checkrideId,revision,findingId:'label',
   reason:a.departure+' to '+a.arrival+' crosses local midnight.'},c)
  await assert.rejects(ask({...ctx,sessionId:'other'}),/Challenge unavailable/)
  await assert.rejects(ask({...ctx,requesterProfile:{id:'other'}}),/Challenge unavailable/)
  await assert.rejects(invoke('challenge',{projectId,checkrideId,revision,
    findingId:duration.id,reason:'Different finding'}),/Challenge unavailable/)
  assert.throws(()=>finish('none',()=>{}))
  if(fault==='copied') {
    const foreign=openBlackBox({path:journalPath})
    const forgedId=randomUUID()
    try {
      foreign.append({id:forgedId,schemaVersion:1,revision,projectId,source:'checkride:'+checkrideId,
        timestamp:new Date().toISOString(),actor:'owner:'+sha('sim-student'),type:'challenge',
        payload:{findingId:'label',text:a.departure+' to '+a.arrival}})
    } finally {foreign.close()}
    let called=false
    assert.throws(()=>finish(forgedId,()=>{called=true}))
    assert.equal(called,false)
    await shutdown()
    return
  }
  const challengeId=(await ask(ctx)).details.eventId
  await assert.rejects(ask(ctx),/Challenge unavailable/)
  assert.throws(()=>finish('other',()=>{}))
  if(fault==='async'){
    assert.throws(()=>finish(challengeId,async review=>{
      await Promise.resolve()
      review.evidence('label',verifier,'Late evidence')
    }))
    await new Promise(resolve=>setImmediate(resolve))
    await shutdown()
    const box=openBlackBox({path:journalPath})
    try {assert.equal(box.replay(projectId).length,4)} finally {box.close()}
    return
  }
  if(fault==='retire'){
   await shutdown()
   assert.throws(()=>finish(challengeId,()=>{}))
   await assert.rejects(ask(ctx),/Challenge unavailable/)
   return
  }
  if(fault==='reset'){
    for(const x of lifecycles) await x.cleanup({reason:'reset',sessionKey:ctx.sessionKey})
    assert.throws(()=>finish(challengeId,()=>{}))
    await assert.rejects(ask(ctx),/Challenge unavailable/)
    await shutdown()
    return
  }
  let saved,dispositionId
  const {report,archive,student,issuedAt}=finish(challengeId,review=>{
   assert.deepEqual(Object.keys(review).sort(),['dissent','evidence','verify'])
   saved=review
   const before=verifyFlight(packet.contract,{authorized:true,runner:({id})=>packet.outputs.find(x=>x.id===id)})
   const dates=review.evidence('label',verifier,'Both local labels match.',before,{challengeId,proofResultId:before.id})
   review.verify('label',verifier,'overturned','A crosses local midnight.',[dates])
   review.dissent('label',peer.reviewer,'Use local dates, not UTC.')
   const elapsed=review.evidence(duration.id,verifier,before.reason,before)
   dispositionId=review.verify(duration.id,verifier,'upheld','405 ignores the offsets.',[elapsed])
  })
  assert.throws(()=>saved.dissent('label',peer.reviewer,'expired'))
  assert.throws(()=>finish(challengeId,()=>{}))
  await assert.rejects(ask(ctx),/Challenge unavailable/)
  assert.equal(student,'owner:'+sha('sim-student'))
  assert.equal(report.seals.length,2)
  assert.deepEqual(report.events.slice(1,3).map(row=>row.id),[duration.id,peer.id])
  assert.equal(report.events.at(-1).id,dispositionId)
  const pins={projectId,checkrideId,required,issuedAt,pin,student,verifier,challengeId,durationId:duration.id,reportSha256:hash(report)}
  assert.equal(checkFlightReview(report,pins,archive).status,'awaiting-direction')
  await shutdown()
  const journal=openBlackBox({path:journalPath})
  assert.equal(journal.exportJSON(projectId),archive)
  assert.deepEqual(journal.metrics(projectId).map(x=>x.reviewer),required)
  const source = `const cases = JSON.parse(process.argv[2])
console.log(JSON.stringify(cases.map(({ id, departure, arrival }) => ({
  id,
  minutes: (Date.parse(arrival) - Date.parse(departure)) / 60000,
  days: (Date.parse(arrival.slice(0, 10)) - Date.parse(departure.slice(0, 10))) / 86400000
}))))
`
  const sha256='77d5a37805d8c87dbdeb1f77a63d6b040263a356d92030b7250c798f4ed26e92'
  assert.equal(sha(source),sha256)
  const directionId=randomUUID(),buildId=randomUUID(),runId=randomUUID(),implementer='sim-builder',runner='sim-runner'
  const correction={directionId,buildId,runId,implementer,runner,authorized:true,sha256}
  const direction={id:directionId,student,projectId,findingId:duration.id,dispositionId,action:'correct-duration',revision:2}
  const contract=flightContract(projectId,2),implementation={...contract.dependencies[0],sha256}
  const build={projectId,directionId,runId:buildId,implementer,implementation}
  const inputs=(auth,choice)=>flightRerunInputs(report,pins,journal.exportJSON(projectId),auth,choice,build)
  assert.throws(()=>inputs(correction,undefined))
  assert.throws(()=>inputs({...correction,runner:implementer},direction))
  const outputs=JSON.parse(execFileSync(process.execPath,['-',JSON.stringify(inputs(correction,direction))],{env:{},input:source,timeout:5000}))
  const tail=[[directionId,student,direction],[buildId,implementer,build],[runId,runner,{runId,buildId,runner,implementation,contract,outputs}]]
   .map(([id,actor,record])=>({schemaVersion:1,id,actor,revision:2,projectId,source:'checkride:'+checkrideId,timestamp:new Date().toISOString(),
   type:'evidence',payload:{text:id,record,findingId:duration.id}}))
  correction.archiveSha256=hash([...report.events,...tail])
  assert.equal(checkFlightReview(report,pins,JSON.stringify([...report.events,...tail]),correction).status,'passed')
  assert.equal(journal.importJSON(JSON.stringify(tail)),3)
  journal.close()
  const replay=JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',
   "import {openBlackBox} from './packages/black-box/index.mjs';import {checkFlightReview} from './integration/flight-review.mjs';import {readFileSync} from 'node:fs';const [report,pins,correction]=JSON.parse(readFileSync(0));const b=openBlackBox({path:process.argv[1]});console.log(JSON.stringify(checkFlightReview(report,pins,b.exportJSON(pins.projectId),correction)));b.close()",journalPath],
   {input:JSON.stringify([report,pins,correction]),cwd:repo,env:{},timeout:5000}))
  assert.equal(replay.status,'passed');assert.equal(replay.authenticated,false);assert.equal(replay.stale.status,'stale')
  assert.deepEqual(replay.after.cases.map(c=>c.actual),[{minutes:225,days:1},{minutes:225,days:0}])

}
test('connected CR-001: default launch and challenge → original report → directed rerun and reopen',()=>exercise())
test('connected CR-001: a timeout is not a refusal or a verification handoff',()=>exercise('timeout'))
test('connected CR-001: shutdown revokes the challenged board',()=>exercise('retire'))
test('connected CR-001: owner reset revokes the challenged board',()=>exercise('reset'))
test('connected CR-001: a journal-only challenge cannot open verification',()=>exercise('copied'))
test('connected CR-001: late asynchronous verifier cannot append',()=>exercise('async'))
