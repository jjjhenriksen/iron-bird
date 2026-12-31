import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { registerReviewBackend } from './review-backend.mjs'

// Synthetic SDK: no OpenShell executable or live workspace.
const id = 'iron-bird-review'
const agentId = 'iron-bird-reviewer'
function fixture() {
  const sandbox = { backend:id, mode:'all', scope:'session', workspaceAccess:'none' }
  const worker = { sandbox, tools:{ deny:['*'], sandbox:{ tools:{ deny:['*'] } } } }
  const remote = { mode:'remote', autoProviders:false, command:'/trusted/openshell', gateway:'lab', workspace:'check' }
  const config = { agents:{entries:{[agentId]:worker}}, plugins:{entries:{openshell:{config:remote}}} }
  const calls = []
  const leases = []
  const states = new Map()
  const manager = {
    async describeRuntime({ entry }) {
      calls.push('describe')
      return states.get(entry.containerName)
    },
    async removeRuntime({ entry }) {
      calls.push('delete:'+entry.containerName)
      states.delete(entry.containerName)
    }
  }
  const sdk = {
    registerSandboxBackend(name, backend) {
      assert.equal(name,id)
      sdk.backend = backend
      return () => calls.push('unregister')
    },
    getSandboxBackendFactory: name => name === id ? sdk.backend?.factory : undefined,
    getSandboxBackendManager: name => name === 'openshell' ? manager : undefined,
    getSandboxBackendWorkdirResolver: name => name === 'openshell' ? () => '/sandbox' : undefined,
    async runPluginCommandWithTimeout({ argv }) {
      const name = argv.at(-3)
      assert.deepEqual(argv, ['/trusted/openshell','--gateway','lab','--workspace','check',
        'sandbox','get',name,'--output','json'])
      calls.push('probe')
      return states.has(name) ? {code:0,stdout:'{}',stderr:''} : {code:1,stdout:'',stderr:'sandbox not found'}
    },
    requireSandboxBackendFactory(name) {
      assert.equal(name,'openshell')
      return async params => {
        calls.push('factory')
        const runtimeId = 'synthetic-'+params.sessionKey.split(':').at(-1)
        const handle = { id:name, runtimeId, mode:'remote', configLabel:'openclaw',
          async runShellCommand() {
            calls.push('initialize')
            states.set(runtimeId, { running:true, configLabelMatch:true })
          } }
        return Object.assign(handle, sdk.substitute)
      }
    }
  }
  const unregister = registerReviewBackend({config},sdk, sessionKey => {
    calls.push('admit')
    if (!sessionKey.endsWith(':a') && !sessionKey.endsWith(':b')) throw Error('not pending')
    return async (handle,release) => {
      leases.push({ handle,release })
      await handle.runShellCommand()
      await sdk.afterAttach?.(handle)
    }
  })
  function params(key = 'a') {
    const sessionKey = 'agent:'+agentId+':subagent:'+key
    const agentWorkspaceDir = '/synthetic'
    const scopeKey = sessionKey+':workspace:'+createHash('sha256').update(agentWorkspaceDir).digest('hex').slice(0,32)
    return { sessionKey, scopeKey, agentWorkspaceDir, cfg:{ ...sandbox, tools:{ deny:['*'] } },
      assertRuntimeCurrent() { if (sdk.expired) throw Error('ended') } }
  }
  return { worker,remote,calls,sdk,leases,states,params,unregister,...sdk.backend }
}

test('synchronous admission binds two original handles, not model tools or a second launch', async () => {
  const f = fixture()
  assert.equal(f.resolveWorkdir(f.params()), '/sandbox')
  const pending = f.factory(f.params())
  assert.deepEqual(f.calls, ['admit','factory'])
  const a = await pending
  assert.deepEqual(f.calls, ['admit','factory','probe','initialize','describe'])
  const b = await f.factory(f.params('b'))
  assert.equal(a.id,id)
  assert.equal(f.leases[0].handle.id,'openshell')
  assert.equal(a.runShellCommand,f.leases[0].handle.runShellCommand)
  assert.notEqual(a.runtimeId,b.runtimeId)
  const target = { entry:{backendId:id,containerName:a.runtimeId} }
  assert.equal((await f.manager.describeRuntime(target)).running,true)
  await assert.rejects(f.manager.removeRuntime(target))
  assert.equal(f.states.size,2)
  await Promise.all([f.leases[0].release(), f.leases[0].release()])
  await f.manager.removeRuntime(target)
  assert.deepEqual([...f.states.keys()],[b.runtimeId])
  assert.deepEqual(f.calls.filter(c => c.startsWith('delete:')),['delete:'+a.runtimeId])
  f.unregister()
  await assert.rejects(f.factory(f.params('c')))
  assert.equal(f.calls.at(-1),'unregister')
})

test('unknown sessions, relaxed policies and shared or reused scopes cannot provision', async () => {
  for (const change of [
    (f,p) => { p.sessionKey = 'agent:main:subagent:a' },
    (f,p) => { p.scopeKey = f.params('b').scopeKey },
    (f,p) => { p.registeredRuntimeIds = ['existing'] },
    (f,p) => { p.cfg.tools.deny = [] },
    (f,p) => { p.cfg.scope = 'agent' },
    (f,p) => { p.cfg.workspaceAccess = 'ro' },
    f => { f.remote.mode = 'mirror' },
    f => { delete f.remote.autoProviders },
    f => { f.remote.autoProviders = true },
    f => { f.remote.providers = ['example'] },
    f => { f.worker.tools.deny = [] },
    f => { f.worker.tools.sandbox.tools.deny = [] }
  ]) {
    const f = fixture()
    const p = f.params()
    change(f,p)
    await assert.rejects(f.factory(p))
    assert.deepEqual(f.calls,[])
  }
  const f = fixture()
  await assert.rejects(f.factory(f.params('c')), /not pending/)
  assert.deepEqual(f.calls,['admit'])
})

test('no adoption on collision, ambiguous miss, duplicate runtime or wrong backend', async () => {
  for (const change of [
    f => f.states.set('synthetic-a', { running:false, configLabelMatch:false }),
    f => { f.sdk.runPluginCommandWithTimeout = async () => ({code:1,stdout:'',stderr:'offline'}) },
    f => { f.sdk.substitute = {mode:'mirror'} },
    f => { f.sdk.substitute = {id:'docker'} },
    f => { f.sdk.substitute = {configLabel:'different'} }
  ]) {
    const f = fixture()
    change(f)
    await assert.rejects(f.factory(f.params()))
    assert.equal(f.leases.length,0)
    assert.ok(!f.calls.some(c => c.startsWith('delete:')))
  }
  const f = fixture()
  await f.factory(f.params())
  f.sdk.substitute = {runtimeId:'synthetic-a'}
  await assert.rejects(f.factory(f.params('b')))
  assert.equal(f.leases.length,1)
})

test('late attachment and untrusted readiness never publish or trigger implicit deletion', async () => {
  for (const change of [
    f => { f.sdk.expired = true },
    f => f.unregister(),
    f => { f.states.get('synthetic-a').running = false },
    f => { f.states.get('synthetic-a').configLabelMatch = false },
    f => { f.leases[0].handle.runtimeId = 'synthetic-b' },
    () => { throw Error('uncertain') }
  ]) {
    const f = fixture()
    f.sdk.afterAttach = () => change(f)
    await assert.rejects(f.factory(f.params()))
    assert.equal(f.leases.length,1)
    assert.equal(f.states.size,1)
  }
})

test('release rechecks provenance and refuses a replaced manager or runtime', async () => {
  for (const change of [
    f => { f.states.get('synthetic-a').configLabelMatch = false },
    f => { f.sdk.getSandboxBackendManager = () => ({}) },
    f => { f.leases[0].handle.runtimeId = 'replacement' }
  ]) {
    const f = fixture()
    await f.factory(f.params())
    change(f)
    await assert.rejects(f.leases[0].release())
    assert.equal(f.states.size,1)
  }
})
