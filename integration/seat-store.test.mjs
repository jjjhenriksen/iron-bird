// Real Ed25519 and file operations in local scratch directories. These tests
// do not assert that two OpenShell sandboxes actually exist or are isolated.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSeatStore } from './seat-store.mjs'

const openssl = ['/usr/bin/openssl','/opt/homebrew/opt/openssl@3/bin/openssl',
  '/usr/local/opt/openssl@3/bin/openssl'].find(path =>
  spawnSync(path,['version']).stdout?.toString().startsWith('OpenSSL 3.'))

async function seat(t, name, corruptForCleanup = false) {
  assert.ok(openssl,'OpenSSL 3 required')
  const cwd = mkdtempSync(join(tmpdir(),'ib33-'))
  const cancel = new AbortController()
  const calls = []
  const handle = {
    runShellCommand({script,stdin,signal,allowFailure}) {
      assert.ok(allowFailure && !signal.aborted)
      const [token,op,data] = JSON.parse(stdin)
      calls.push({op,data})
      // Substitute only the scratch root and the local OpenSSL 3 binary.
      const local = script.replace('"/tmp/iron-bird-', '"./iron-bird-')
        .replace('"/usr/bin/openssl"',JSON.stringify(openssl))
      const input = JSON.stringify([token,op,handle.before?.(op,data) ?? data])
      const {stdout,stderr,status:code} = spawnSync('/bin/sh',['-c',local],{cwd,input,timeout:3000})
      return handle.after?.(op,{stdout,stderr,code}) ?? {stdout,stderr,code}
    }
  }
  const store = await createSeatStore(handle,cancel.signal)
  t.after(async () => {
    try { if (!corruptForCleanup) await store.dispose() }
    finally { rmSync(cwd,{recursive:true,force:true}) }
  })
  const dir = join(cwd,readdirSync(cwd)[0])
  const binding = Object.freeze({taskId:name,runId:'run-'+name,sessionKey:'session-'+name,
    sessionId:'id-'+name,workspaceId:'workspace-'+name,contextId:'ctx-'+name,
    pin:'pin',checkrideId:'ride',sealed:false,historyExposed:false})
  const marker = 'marker-'+name
  const text = 'Synthetic "finding"\n$(false) 🛩 '+name
  const stage = peer => store.stage({binding,text,marker,peerKey:peer.publicKey})
  return {store,dir,handle,calls,cancel,stage,marker,text}
}

async function pair(t) {
  const a = await seat(t,'A')
  const b = await seat(t,'B')
  await a.stage(b.store)
  await b.stage(a.store)
  return [a,b]
}

test('two local seats perform own/own/peer/peer/own/own with signed decisions', async t => {
  const [a,b] = await pair(t)
  assert.notEqual(a.store.publicKey,b.store.publicKey)
  assert.equal(statSync(a.dir).mode & 0o777,0o700)
  assert.equal(statSync(join(a.dir,'key')).mode & 0o777,0o600)
  assert.deepEqual(JSON.parse(readFileSync(join(a.dir,'finding'))),[a.text,a.marker])
  await assert.rejects(a.stage(b.store))
  const own = async (x,n) => assert.deepEqual(await x.store.read(x.store,n),
    {status:'read',marker:x.marker})
  await own(a,'1')
  await own(b,'2')
  const ab = await a.store.read(b.store,'3')
  const ba = await b.store.read(a.store,'4')
  for (const result of [ab,ba]) {
    assert.deepEqual(Object.keys(result),['status','denialHash'])
    assert.equal(result.status,'denied')
    assert.match(result.denialHash,/^[a-f0-9]{64}$/)
  }
  assert.notEqual(ab.denialHash,ba.denialHash)
  assert.ok(!JSON.stringify(b.calls.slice(2)).includes(a.marker))
  await own(a,'5')
  await own(b,'6')
  await assert.rejects(a.store.read(b.store,'3'))
  await assert.rejects(b.store.read(a.store,'3'))
  await assert.rejects(a.store.read({...b.store},'7'))
  await assert.rejects(({...a.store}).read(b.store,'8'))
})

test('target verifies the actor; host rejects unsigned or stale denials and command errors', async t => {
  const [a,b] = await pair(t)
  const probe = challenge => a.store.read(b.store,challenge)
  let targetCode
  b.handle.after = (op,result) => { if (op === 'decide') targetCode = result.code }
  b.handle.before = (op,data) => op === 'decide' ? [data[0],'00'.repeat(64)] : undefined
  await assert.rejects(probe('forged actor'))
  assert.equal(targetCode,1)
  delete b.handle.before
  let old
  b.handle.after = (op,result) => { if (op === 'decide') old = result }
  assert.equal((await probe('fresh')).status,'denied')
  b.handle.after = op => op === 'decide' ? old : undefined
  await assert.rejects(probe('stale response'))
  b.handle.after = op => op === 'decide' ? {...old,code:1} : undefined
  await assert.rejects(probe('failure'))
  delete b.handle.after
  rmSync(join(b.dir,'finding'))
  await assert.rejects(probe('missing'))
  await assert.rejects(b.store.read(b.store,'missing own'))
})

test('validly signed own read fails if the finding changed but its marker did not', async t => {
  const a = await seat(t,'A')
  const b = await seat(t,'B')
  a.handle.before = (op,data) => { if (op === 'stage') data[3] = 'other finding' }
  await a.stage(b.store)
  await b.stage(a.store)
  await assert.rejects(a.store.read(a.store,'own'))
})

test('aborting either side blocks reads but not idempotent cleanup', async t => {
  const [a,b] = await pair(t)
  b.cancel.abort()
  await assert.rejects(a.store.read(b.store,'cancelled'))
  await Promise.all([b.store.dispose(),b.store.dispose()])
  assert.equal(existsSync(b.dir),false)
  assert.equal(b.calls.filter(x => x.op === 'dispose').length,1)
  await assert.rejects(b.store.read(a.store,'disposed'))
  await assert.rejects(a.store.read(b.store,'disposed'))
})

test('cleanup cannot certify a missing or substituted seat; failed init is not retried', async t => {
  for (const fault of ['missing directory','missing key','rotated key']) {
    const {store,dir,calls} = await seat(t,fault,true)
    if (fault === 'rotated key') {
      const result = spawnSync(openssl,['genpkey','-algorithm','ED25519','-out','key'],{cwd:dir})
      assert.equal(result.status,0)
    } else if (fault === 'missing key') rmSync(join(dir,'key'))
    else rmSync(dir,{recursive:true})
    await assert.rejects(store.dispose())
    await assert.rejects(store.dispose())
    assert.equal(calls.filter(x => x.op === 'dispose').length,1)
    if (fault !== 'missing directory') assert.ok(existsSync(dir))
  }
  let calls = 0
  const controller = new AbortController()
  await assert.rejects(createSeatStore({runShellCommand() {
    calls++
    controller.abort()
    return new Promise(() => {})
  }},controller.signal))
  assert.equal(calls,1)
})
