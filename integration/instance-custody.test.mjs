// Simulated lifecycle owner and Gateway. Exercise the staged qualification
// entry, real store program, signed operations and private SQLite journal.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { openBlackBox } from '../packages/black-box/index.mjs'

const sha = x => createHash('sha256').update(x).digest('hex')
const worker = 'iron-bird-reviewer'
const backend = 'iron-bird-review'
const required = ['systems','safety']
const openssl = ['/usr/bin/openssl','/opt/homebrew/opt/openssl@3/bin/openssl',
  '/usr/local/opt/openssl@3/bin/openssl'].find(path =>
  spawnSync(path,['version']).stdout?.toString().startsWith('OpenSSL 3.'))

async function stage(t,stock) {
  const dir = mkdtempSync(join(tmpdir(),'ib-custody-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const module = join(dir,'node_modules/openclaw')
  mkdirSync(join(dir,'node_modules'))
  let sdk
  if (stock && process.env.IRON_BIRD_SDK) {
    symlinkSync(process.env.IRON_BIRD_SDK,module,'dir')
    const sandboxSdk = createRequire(join(dir,'probe.cjs'))('openclaw/plugin-sdk/sandbox')
    assert.equal(typeof sandboxSdk.registerSandboxBackend,'function')
    t.diagnostic('Installed SDK '+JSON.parse(readFileSync(join(module,'package.json'))).version+
      '; simulated registration; no sandbox or model')
  }
  else {
    mkdirSync(module)
    writeFileSync(join(module,'package.json'),JSON.stringify({exports:{
      './plugin-sdk/plugin-entry':'./entry.mjs','./plugin-sdk/sandbox':'./sandbox.cjs'}}))
    writeFileSync(join(module,'entry.mjs'),'export const definePluginEntry = x => x')
    writeFileSync(join(module,'sandbox.cjs'),'module.exports = {}')
    sdk = createRequire(import.meta.url)(join(module,'sandbox.cjs'))
  }
  const path = join(dir,'artifact')
  execFileSync(process.execPath,['plugins/review-board/build.mjs',path,'--qualification'],
    {cwd:new URL('..',import.meta.url)})
  const {default:plugin} = await import(join(path,'index.mjs'))
  return {dir,sdk,plugin}
}

async function exercise(t,fault) {
  const stock = fault === 'stock'
  const {dir,sdk,plugin} = await stage(t,stock)
  const sandbox = {backend,mode:'all',scope:'session',workspaceAccess:'none'}
  const restricted = {sandbox,tools:{deny:['*'],sandbox:{tools:{deny:['*']}}},
    model:{primary:'fixture/only',fallbacks:[]}}
  const snapshot = 'Synthetic: elapsed minutes for equal UTC instants'
  const spec = {revision:1,projectId:'sample',scope:'synthetic',pin:sha(snapshot)}
  const tools=[], hooks=[], commands=[], removed=[], attempts=[], sessions=new Map()
  const active=new Map(), digests=new Map()
  let cleanup, dispatched=0, loose=0, checks=0
  let lifecycle, late
  const manager = {
    describeRuntime() {return {running:true,configLabelMatch:true}},
    removeRuntime() { loose++; throw Error('name-only removal') }
  }
  const records = join(dir,'iron-bird-review-leases')
  if (sdk) Object.assign(sdk,{
    getSandboxBackendFactory:()=>null,
    registerSandboxBackend(id,registration) {
      assert.equal(id,backend)
      sdk.factory=registration.factory
      return ()=>{delete sdk.factory}
    },
    getSandboxBackendManager:()=>manager,
    runPluginCommandWithTimeout:({argv})=>active.has(argv.at(-3)) ?
      {code:0,stdout:'{}',stderr:''}:{code:1,stdout:'',stderr:'sandbox not found'},
    requireSandboxBackendFactory:()=>({sessionKey})=>({
      id:'openshell',mode:'remote',configLabel:'openclaw',runtimeId:'sim-'+sha(sessionKey).slice(0,10),
      runShellCommand(){loose++;throw Error('unbound command')}
    })
  })
  function exact(handle,b) {
    const record = active.get(b.name)
    assert.equal(record?.handle,handle)
    assert.equal(record?.ticket,b.ticket)
    assert.equal(record?.generation,b.generation)
    assert.equal(record?.instanceId,b.instanceId)
    return record
  }
  const owner={
    assertAvailable(){return !(fault==='revoked' && ++checks>1)},
    createForHandle(handle,request) {
      const {ticket,name,sessionKey,scopeKey}=request
      const pending=join(records,sha(JSON.stringify([backend,name]))+'.pending')
      const intent=JSON.parse(readFileSync(pending,'utf8'))
      assert.equal(Object.isFrozen(request.facade),true)
      assert.equal(request.facade.runtimeId,handle.runtimeId)
      assert.equal(intent.ticketHash,sha(ticket))
      assert.equal(intent.sessionHash,sha(sessionKey))
      assert.ok(!active.has(name))
      const instanceId='instance-'+name, generation='epoch-1'
      const receipt={handle,...request,instanceId,generation,created:true}
      active.set(name,receipt)
      mkdirSync(join(dir,name))
      const digest=sha(JSON.stringify(['ib33/instance',ticket,name,scopeKey,sessionKey,instanceId,generation]))
      digests.set(sessionKey,digest)
      if(fault==='lost create') throw Error('no reply')
      if(fault==='wrong create') return {...receipt,ticket:'wrong'}
      if(fault==='foreign facade') return {...receipt,facade:{...request.facade}}
      if(fault==='late create') queueMicrotask(()=>{
        late=assert.rejects(lifecycle.cleanup({sessionKey,reason:'reset'}),/cleanup unconfirmed/)
      })
      return receipt
    },
    commandExact(handle,b,{script,stdin}) {
      const op=JSON.parse(stdin)[1]
      const current=exact(handle,b)
      const path=join(records,sha(JSON.stringify([backend,b.name]))+'.pending.created')
      assert.equal(JSON.parse(readFileSync(path,'utf8')).instanceDigest,digests.get(b.sessionKey))
      commands.push(op)
      const local=script.replace('"/tmp/iron-bird-', '"./iron-bird-')
        .replace('"/usr/bin/openssl"',JSON.stringify(openssl))
      const {stdout,stderr,status:code}=spawnSync('/bin/sh',['-c',local],
        {cwd:join(dir,b.name),input:stdin,timeout:3000})
      if(fault==='replacement' && op==='dispose')
        active.set(b.name,{...current,instanceId:'unrelated'})
      return {...b,output:{stdout,stderr,code},
        generation:fault==='generation' && op==='stage'?'changed':b.generation}
    },
    removeExact(handle,b) {
      attempts.push(b.instanceId)
      exact(handle,b)
      active.delete(b.name)
      removed.push(b.instanceId)
      if(fault==='lost removal') throw Error('unconfirmed')
      return {...b,removed:true,instanceId:fault==='foreign receipt'?'other':b.instanceId}
    },
    confirmAbsent(b) {return fault!=='unknown absence' && !active.has(b.name)}
  }
  if(fault==='partial owner') delete owner.removeExact
  async function emit(name,event,ctx) {
    for (const [type,fn] of hooks) if(type===name) await fn(event,ctx)
  }
  const subagent={
    async run({sessionKey,message,extraSystemPrompt}) {
      dispatched++
      const handle=await sdk.factory({sessionKey,agentWorkspaceDir:'/lab',
        scopeKey:sessionKey+':workspace:'+sha('/lab').slice(0,32),
        cfg:{...sandbox,tools:{deny:['*']}},assertRuntimeCurrent(){}})
      assert.equal(active.get(handle.runtimeId).facade,handle)
      const runId='private-run-'+dispatched, sessionId='private-session-'+dispatched
      const ctx={sessionKey,sessionId,runId,agentId:worker,sandboxed:true}
      sessions.set(sessionKey,{sessionId,pluginOwnerId:plugin.id,runId,tail:message.split('\n').at(-1),ctx})
      await emit('llm_input',{runId,sessionId,provider:'fixture',model:'only',prompt:message,
        systemPrompt:extraSystemPrompt,tools:[],imagesCount:0,historyMessages:[],
        freshWorkspaceEvidence:{sessionKey,runId,sessionId,carrierDigest:null,
          runtimeDigest:sha(JSON.stringify([backend,handle.runtimeId])),
          instanceDigest:fault==='wrong projection'?'wrong':digests.get(sessionKey)}},ctx)
      return {sessionKey,runId}
    },
    async waitForRun({runId}) {
      const {tail,ctx}=Array.from(sessions.values()).find(s=>s.runId===runId)
      await emit('subagent_ended',{targetSessionKey:ctx.sessionKey,runId,targetKind:'subagent',outcome:'ok'},ctx)
      return {runId,status:'ok',sessionKey:ctx.sessionKey,
        terminalReply:{disposition:'visible',text:'Synthetic finding\n'+tail}}
    },
    getCurrentExecution({sessionKey}) {return {runId:sessions.get(sessionKey).runId,generation:1}}
  }
  const api={
    registrationMode:'full', lifecycle:{registerRuntimeLifecycle(x){lifecycle=x;cleanup=x.dispose}},
    config:{agents:{entries:{[worker]:restricted}},plugins:{entries:{
      openshell:{config:{mode:'remote',autoProviders:false}},[plugin.id]:{hooks:{allowConversationAccess:true}}}}},
    pluginConfig:{...spec,minimum:2,required,allowPlanning:true,allowLaunch:true,sharedReviewer:true,connected:true},
    runtime:{subagent,agent:{session:{getSessionEntryAsync:({sessionKey})=>sessions.get(sessionKey)}},
      sandbox:{resolveWorkspaceAuthority:()=>({sandboxed:true,workspaceAccess:'none'})},
      state:{resolveStateDir:()=>dir}},
    registerTool:tool=>tools.push(tool), on:(name,fn)=>hooks.push([name,fn]),
    reviewInstanceOwner:stock?undefined:owner
  }
  assert.throws(()=>plugin.register({...api,pluginConfig:{...api.pluginConfig,connected:false}}))
  plugin.register(api)
  const context={senderIsOwner:true,agentId:'main',sessionId:'original',sessionKey:'owner',workspaceDir:'/lab'}
  const launch=()=>tools.map(x=>typeof x==='function'?x(context):x)
    .find(x=>x.name==='iron_bird_review_launch').execute('fixture',{schemaVersion:1,...spec,id:'ride',
      snapshot,reviewers:required.map(id=>({id,kind:'agent'}))})
  if (stock || fault==='partial owner') {
    const result=await launch()
    assert.equal(result.details.connection.status,'blocked')
    assert.equal(dispatched,0)
    assert.equal(cleanup,undefined)
    assert.ok(!readdirSync(dir).some(x=>x.startsWith('iron-bird-')))
    return
  }
  assert.ok(openssl)
  const uncertain=['replacement','lost create','wrong create','lost removal','foreign receipt','unknown absence',
    'foreign facade','late create'].includes(fault)
  if(uncertain) await assert.rejects(launch(),/cleanup unconfirmed/)
  else {
    const result=await launch()
    assert.equal(result.details.connection.status,fault?'blocked':'revealed')
    if(!fault) {
      assert.equal(result.details.connection.ownReads,4)
      assert.equal(result.details.connection.peerDenials,2)
      assert.equal(commands.filter(op=>op==='decide').length,6)
      assert.equal(new Set(removed).size,2)
      assert.doesNotMatch(JSON.stringify(result),/instance-|ticket|epoch-|private-run-/)
    }
  }
  const journals=join(dir,'iron-bird-checkrides')
  const [file]=readdirSync(journals)
  const box=openBlackBox({path:join(journals,file)})
  try {
    assert.deepEqual(box.replay(spec.projectId).map(row=>row.type),fault?[]:['finding','finding'])
  } finally {box.close()}
  const pending=readdirSync(records)
  if(fault==='late create') {
    assert.ok(late)
    await late
    assert.equal(pending.length,2)
    assert.deepEqual(commands,[])
    assert.deepEqual(attempts,[])
  }
  if(fault==='foreign facade') {
    assert.equal(pending.length,1)
    assert.deepEqual(commands,[])
    assert.deepEqual(attempts,[])
  }
  assert.equal(pending.length>0,uncertain)
  assert.equal(new Set(attempts).size,attempts.length)
  const count=attempts.length
  await cleanup()
  assert.equal(loose,0)
  assert.equal(attempts.length,count)
  if(fault==='revoked') assert.equal(dispatched,0)
  if(fault==='wrong projection') assert.ok(!commands.includes('stage'))
  if(fault==='lost create'||fault==='wrong create') {
    assert.deepEqual(commands,[])
    assert.equal(removed.length,0)
  }
  if(fault==='replacement') {
    assert.equal(attempts.length,2)
    assert.equal(removed.length,0)
    assert.equal(active.size,2)
    assert.ok([...active.values()].every(x=>x.instanceId==='unrelated'))
    assert.equal(pending.length,4)
  }
  if(uncertain) {
    // The same private state cannot start another review after re-registration.
    tools.length=0
    plugin.register(api)
    assert.equal((await launch()).details.connection.status,'blocked')
    assert.equal(attempts.length,count)
  }
}

test('qualification: missing owner blocks before dispatch on stock SDK',t=>exercise(t,'stock'))
test('qualification: two original instances, four own reads, two signed refusals, cleanup, reveal',
  t=>exercise(t))
for(const fault of ['partial owner','revoked','lost create','wrong create','wrong projection',
  'foreign facade','late create',
  'generation','replacement','lost removal','foreign receipt','unknown absence'])
  test('qualification: no disclosure on '+fault,t=>exercise(t,fault))
