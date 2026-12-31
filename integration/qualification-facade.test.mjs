// #33: the Gateway must not get the lazy OpenShell operations the owner is fencing.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { registerReviewBackend } from './review-backend.mjs'

const agent='iron-bird-reviewer', id='iron-bird-review'
const key='agent:'+agent+':subagent:synthetic'
const scope=key+':workspace:'+createHash('sha256').update('/lab').digest('hex').slice(0,32)

async function setup(witnessed=false,commitment) {
  let factory, seen, release, active=false, loose=0, removals=0
  function unbound(){ loose++; return {} }
  const raw={id:'openshell',runtimeId:'synthetic-seat',runtimeLabel:'test',configLabel:'openclaw',
    workdir:'/sandbox',mode:'remote',runShellCommand:unbound,runRemoteShellScript:unbound,
    createFsBridge:unbound,buildExecSpec:unbound,validateWorkdir:unbound,finalizeExec:unbound,
    env:{INTERNAL:'fixture'},futureOperation:unbound}
  const cfg={scope:'session',workspaceAccess:'none',mode:'all',backend:id,tools:{deny:['*']}}
  const worker={sandbox:cfg,tools:{deny:['*'],sandbox:{tools:cfg.tools}}}
  const config={agents:{entries:{[agent]:worker}},plugins:{entries:{openshell:{
    config:{mode:'remote',autoProviders:false}}}}}
  const manager={describeRuntime:async()=>({running:active,configLabelMatch:true}),removeRuntime:unbound}
  const sdk={getSandboxBackendFactory:()=>null,registerSandboxBackend(name,spec){
    assert.equal(name,id)
    factory=spec.factory
    return ()=>{}
  },getSandboxBackendManager:()=>manager,requireSandboxBackendFactory:()=>async()=>raw,
  runPluginCommandWithTimeout:async()=>active?{code:0,stdout:'{}',stderr:''}:
    {code:1,stdout:'',stderr:'sandbox not found'}}
  const owner={async remove(h){ assert.equal(h,raw);removals++;active=false }}
  const unregister=registerReviewBackend({config},sdk,session=>{
    assert.equal(session,key)
    return async(h,done,scopeKey,facade)=>{
      assert.equal(h,raw)
      assert.equal(scopeKey,scope)
      seen=facade
      release=done
      active=true
      if(witnessed)assert.throws(()=>facade.isolatedCompletionInstanceDigest)
      return commitment
    }
  },owner,undefined,witnessed)
  const handle=await factory({sessionKey:key,scopeKey:scope,agentWorkspaceDir:'/lab',cfg,
    assertRuntimeCurrent(){assert.equal(loose,0)}})
  assert.notEqual(handle,raw)
  assert.equal(handle,seen)
  assert.ok(Object.isFrozen(handle))
  return {handle,unregister,release,counts:()=>[loose,removals]}
}

test('qualification exports no by-name operation or private backend state',async()=>{
  const {handle,counts,release,unregister}=await setup()
  assert.equal(handle.runtimeId,'synthetic-seat')
  assert.equal(handle.workdir,'/sandbox')
  for(const k of ['runRemoteShellScript','validateWorkdir','finalizeExec','futureOperation','env'])
    assert.ok(!Object.hasOwn(handle,k),k)
  await assert.rejects(handle.runShellCommand({}),/unavailable/i)
  await assert.rejects(handle.buildExecSpec({}),/unavailable/i)
  assert.deepEqual(counts(),[0,0])
  await Promise.all([release(),release()])
  unregister()
  await assert.rejects(handle.runShellCommand({}),/unavailable/i)
  assert.deepEqual(counts(),[0,1])
})

test('qualification binds the filesystem callback to the original object without delegating I/O',async()=>{
  const {handle,counts,release,unregister}=await setup()
  const sandbox={backend:handle,sessionKey:key,workspaceAccess:'none',backendId:id,runtimeId:handle.runtimeId,enabled:true}
  for(const delta of [{backend:{...handle}},{sessionKey:'other'},{workspaceAccess:'ro'},
    {backendId:'different'},{runtimeId:'other'},{enabled:false}])
    assert.throws(()=>handle.createFsBridge({sandbox:{...sandbox,...delta}}))
  const fs=handle.createFsBridge({sandbox})
  assert.ok(Object.isFrozen(fs))
  assert.throws(()=>fs.resolvePath({filePath:'.'}))
  for(const op of ['readFile','readDirectory','writeFile','rename','mkdirp','remove','stat'])
    await assert.rejects(fs[op]({filePath:'.'}),/unavailable/i)
  await release()
  unregister()
  assert.throws(()=>handle.createFsBridge({sandbox}))
  assert.deepEqual(counts(),[0,1])
})

test('only an active witnessed lease exposes its original instance commitment',async()=>{
  const digest=createHash('sha256').update('original').digest('hex')
  for(const invalid of [undefined,'','name',digest+'0'])await assert.rejects(setup(true,invalid))
  const normal=await setup(false,digest)
  assert.equal(normal.handle.isolatedCompletionInstanceDigest,undefined)
  await normal.release()
  normal.unregister()
  const {handle,release,counts,unregister}=await setup(true,digest)
  assert.equal(handle.isolatedCompletionInstanceDigest,digest)
  assert.ok(Object.isFrozen(handle))
  await release()
  assert.throws(()=>handle.isolatedCompletionInstanceDigest)
  unregister()
  assert.deepEqual(counts(),[0,1])
})
