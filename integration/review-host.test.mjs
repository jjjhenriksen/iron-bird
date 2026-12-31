// Simulated Gateway callbacks and backend transport; real packaged plugin,
// fixed sandbox program, keys, signed access operations, and Black Box replay.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { openBlackBox } from '../packages/black-box/index.mjs'

const hash = x => createHash('sha256').update(x).digest('hex')
const worker = 'iron-bird-reviewer'
const alias = 'iron-bird-review'
const openssl = ['/usr/bin/openssl','/opt/homebrew/opt/openssl@3/bin/openssl',
  '/usr/local/opt/openssl@3/bin/openssl'].find(path =>
  spawnSync(path,['version']).stdout?.toString().startsWith('OpenSSL 3.'))

async function exercise(t,fault) {
  assert.ok(openssl)
  const base = mkdtempSync(join(tmpdir(),'ib-host-'))
  t.after(() => rmSync(base,{recursive:true,force:true}))
  const root = join(base,'artifact')
  const sdkPath = join(base,'node_modules/openclaw')
  mkdirSync(sdkPath,{recursive:true})
  writeFileSync(join(sdkPath,'package.json'),JSON.stringify({exports:{
    './plugin-sdk/plugin-entry':'./entry.mjs','./plugin-sdk/sandbox':'./sandbox.cjs'
  }}))
  writeFileSync(join(sdkPath,'entry.mjs'),'export const definePluginEntry = entry => entry')
  writeFileSync(join(sdkPath,'sandbox.cjs'),'module.exports = {}')
  const sdk = createRequire(import.meta.url)(join(sdkPath,'sandbox.cjs'))
  execFileSync(process.execPath,['plugins/review-board/build.mjs',root],
    {cwd:new URL('..',import.meta.url)})
  const plugin = (await import(join(root,'index.mjs'))).default
  const sandbox = {backend:alias,mode:'all',scope:'session',workspaceAccess:'none'}
  const restricted = {sandbox,tools:{deny:['*'],sandbox:{tools:{deny:['*']}}},
    model:{primary:'fixture/only',fallbacks:[]}}
  const records = new Map(), hooks = [], tools = [], calls = [], retired = []
  const snapshot = 'Synthetic: 1 mm'
  const spec = {projectId:'lab',scope:'test',pin:hash(snapshot),revision:1}
  const roles = ['metrology','statistics']
  const manager = {
    describeRuntime:() => ({running:true,configLabelMatch:true}),
    removeRuntime({entry}) {
      if (fault === 'cleanup') throw Error('not confirmed')
      retired.push(entry.containerName)
    }
  }
  Object.assign(sdk,{
    getSandboxBackendFactory:() => null,
    registerSandboxBackend(name,registration) {
      assert.equal(name,alias)
      sdk.factory = registration.factory
      return () => { sdk.factory = undefined }
    },
    getSandboxBackendManager:() => manager,
    runPluginCommandWithTimeout:() => ({code:1,stderr:'sandbox not found',stdout:''}),
    requireSandboxBackendFactory:() => ({sessionKey}) => {
      const runtimeId = 'fixture-'+hash(sessionKey).slice(0,16)
      const cwd = join(base,runtimeId)
      mkdirSync(cwd)
      return {id:'openshell',mode:'remote',configLabel:'openclaw',runtimeId,
        runShellCommand({script,stdin}) {
          const op = JSON.parse(stdin)[1]
          calls.push(op)
          if (fault === 'timeout' && op === 'decide') throw Error('No response')
          const local = script.replace('"/tmp/iron-bird-', '"./iron-bird-')
            .replace('"/usr/bin/openssl"',JSON.stringify(openssl))
          const {stdout,stderr,status:code} = spawnSync('/bin/sh',['-c',local],{cwd,input:stdin,timeout:3000})
          return {stdout,stderr,code}
        }}
    }
  })
  async function emit(name,event,ctx) {
    for (const [type,callback] of hooks) if (type === name) await callback(event,ctx)
  }
  const subagent = {
    async run(request) {
      const {sessionKey,message,extraSystemPrompt} = request
      assert.equal(request.disableTools,true)
      assert.equal(request.deliver,false)
      const seq = records.size
      const runId = 'private-run-'+seq, sessionId = 'private-session-'+seq
      const sandboxHandle = await sdk.factory({sessionKey,scopeKey:sessionKey+':workspace:'+hash('/lab').slice(0,32),
        cfg:{...sandbox,tools:{deny:['*']}},agentWorkspaceDir:'/lab',assertRuntimeCurrent() {}})
      const context = {agentId:worker,sessionKey,sessionId,runId,sandboxed:false}
      const row = {sessionId,pluginOwnerId:plugin.id,lifecycleRevision:'original',
        systemPromptReport:{source:'run',generatedAt:Date.now(),sessionId,sessionKey,provider:'fixture',
          model:'only',tools:{entries:[]},sandbox:{mode:'all',sandboxed:true},systemPrompt:{hash:hash(extraSystemPrompt)}}}
      records.set(sessionKey,{row,runId,tail:message.split('\n').at(-1),context})
      const carrier = {role:'custom',customType:'openclaw.runtime-context',content:'Current clock',
        display:false,details:{source:'openclaw-runtime-context',runtimeContextCarrier:true}}
      const evidence = {runId,sessionId,sessionKey,carrierDigest:hash(JSON.stringify(carrier)),
        runtimeDigest:hash(JSON.stringify([alias,sandboxHandle.runtimeId]))}
      if (fault === 'history') carrier.content = 'Inherited message'
      if (fault === 'replacement') evidence.runtimeDigest = hash('another runtime')
      const event = {sessionId,runId,prompt:message,systemPrompt:extraSystemPrompt,provider:'fixture',
        model:'only',imagesCount:0,tools:[],historyMessages:[carrier],
        freshWorkspaceEvidence:fault === 'missing' ? undefined : evidence}
      if (fault === 'unbound empty history') {
        context.sandboxed = true
        event.historyMessages = []
        delete event.freshWorkspaceEvidence
      }
      await emit('llm_input',event,context)
      if (fault === 'duplicate') await emit('llm_input',event,context)
      if (fault === 'partial') throw Error('Acknowledgement lost')
      return {sessionKey,runId}
    },
    async waitForRun({runId}) {
      const rec = [...records.values()].find(r => r.runId === runId)
      await emit('subagent_ended',{targetSessionKey:rec.context.sessionKey,runId,
        targetKind:'subagent',outcome:'ok'},rec.context)
      return {runId,status:'ok',terminalReply:{disposition:'visible',text:'Synthetic answer\n'+rec.tail}}
    },
    getCurrentExecution({sessionKey,taskRunId}) {
      assert.equal(records.get(sessionKey).runId,taskRunId)
      return {runId:taskRunId,generation:(fault === 'rotated' && calls.includes('sign')) ||
        (fault === 'rotation during release' && retired.length) ? 1 : 0}
    }
  }
  let cleanup
  plugin.register({
    registrationMode:'full',lifecycle:{registerRuntimeLifecycle(spec) { cleanup = spec.cleanup }},
    config:{agents:{entries:{[worker]:restricted}},plugins:{entries:{
      openshell:{config:{mode:'remote',autoProviders:false}},[plugin.id]:{hooks:{allowConversationAccess:true}}
    }}},
    pluginConfig:{...spec,minimum:2,required:roles,allowPlanning:true,allowLaunch:true,
      sharedReviewer:true,connected:true},
    on:(name,callback) => hooks.push([name,callback]),
    registerTool:tool => tools.push(tool),
    runtime:{agent:{session:{getSessionEntryAsync:({sessionKey}) => records.get(sessionKey)?.row}},
      subagent,state:{resolveStateDir:() => base},sandbox:{resolveWorkspaceAuthority:() =>
        ({sandboxed:true,workspaceAccess:'none',confinementError:'target sandbox backend does not provide local workspace confinement.'})}}
  })
  const owner = {senderIsOwner:true,agentId:'main',sessionKey:'owner',sessionId:'original',workspaceDir:'/lab'}
  const invoke = (name,args,ctx=owner) => tools.map(tool=>typeof tool === 'function'?tool(ctx):tool)
    .find(t=>t.name==='iron_bird_review_'+name).execute('id',args)
  const args = {...spec,id:'test',schemaVersion:1,snapshot,reviewers:roles.map(id=>({id,kind:'agent'}))}
  const result = await invoke('launch',args)
  assert.doesNotMatch(JSON.stringify(result),/private-session|private-run|:subagent:|denialHash|publicKey/)
  const dir = join(base,'iron-bird-checkrides')
  const [db] = readdirSync(dir)
  function replay() {
    const box = openBlackBox({path:join(dir,db)})
    try { return box.replay('lab') } finally { box.close() }
  }
  const connection = result.details.connection
  if (fault) {
    assert.equal(connection.status,'blocked')
    assert.doesNotMatch(JSON.stringify(result),/Synthetic answer/)
    assert.deepEqual(replay(),[])
    if (fault !== 'cleanup') assert.equal(retired.length,records.size)
    if (['history','missing','replacement','duplicate','partial'].includes(fault))
      assert.ok(!calls.includes('stage'))
  } else {
    assert.equal(connection.status,'revealed')
    assert.equal(connection.ownReads,4)
    assert.equal(connection.peerDenials,2)
    assert.equal(calls.filter(op=>op==='decide').length,6)
    assert.equal(new Set(retired).size,2)
    const findingId = connection.findings[0].id
    const challenge = {projectId:'lab',revision:1,checkrideId:'test',findingId,reason:'Check units'}
    await assert.rejects(invoke('challenge',challenge,{...owner,sessionId:'wrong'}))
    assert.deepEqual(replay().map(r=>r.type),['finding','finding'])
    await invoke('challenge',challenge)
    const rows = replay()
    assert.deepEqual(rows.map(r=>r.type),['finding','finding','challenge'])
    assert.equal(rows[2].payload.findingId,findingId)
    await assert.rejects(invoke('launch',args))
    assert.equal(records.size,2)
  }
  const obligations = readdirSync(join(base,'iron-bird-review-leases'))
  assert.equal(obligations.length, fault === 'cleanup' ? 2 : 0)
  for (const name of obligations) assert.match(name,/^[a-f0-9]{64}\.pending$/)
  await cleanup({reason:'disable'})
  assert.equal(sdk.factory,undefined)
}

test('packaged host with synthetic Gateway and real signed store: reveal, challenge, reopen', t=>exercise(t))
for (const fault of ['missing','history','replacement','rotated','duplicate','partial','timeout','cleanup'])
  test('private finding host releases no findings: '+fault,t=>exercise(t,fault))

test('an empty history and sandbox flag cannot substitute for a runtime binding',
  t => exercise(t, 'unbound empty history'))

test('generation rotation inside cleanup withholds both findings and the journal',
  t => exercise(t, 'rotation during release'))

test('a failed hook registration unwinds the backend; inspection teardown is idempotent', async t => {
  const { registerReviewHost } = await import('./review-host.mjs')
  const root = mkdtempSync(join(tmpdir(),'ib-reg-'))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  let live = false, released = 0, lifecycle
  const sdk = {getSandboxBackendFactory:() => live, registerSandboxBackend() {
    live = true
    return () => { live = false; released++ }
  }}
  const api = {
    registrationMode:'full',
    config:{agents:{entries:{[worker]:{sandbox:{backend:alias,scope:'session',mode:'all',workspaceAccess:'none'},
      tools:{deny:['*'],sandbox:{tools:{deny:['*']}}}}}},
      plugins:{entries:{openshell:{config:{mode:'remote',autoProviders:false}},
        'iron-bird-review-board':{hooks:{allowConversationAccess:true}}}}},
    pluginConfig:{required:['a','b'],connected:true,sharedReviewer:true,allowLaunch:true},
    lifecycle:{registerRuntimeLifecycle(h) { lifecycle = h }},
    runtime:{agent:{session:{getSessionEntryAsync() {}}},subagent:{getCurrentExecution() {}},
      state:{resolveStateDir:()=>root}},
    on() { throw Error('hook unavailable') }
  }
  assert.throws(()=>registerReviewHost(api,sdk), /hook unavailable/)
  assert.equal(live,false)
  api.on = () => {}
  registerReviewHost(api,sdk)
  assert.equal(live,true)
  await lifecycle.dispose()
  await lifecycle.cleanup({reason:'disable'})
  assert.equal(released,2)
  writeFileSync(join(root,'iron-bird-review-leases','unknown.pending'),'pending')
  assert.throws(()=>registerReviewHost(api,sdk), /unavailable/)
  assert.equal(live,false)
})
