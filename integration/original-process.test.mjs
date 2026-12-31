import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { connectOriginal, originalArgs } from './original-process.mjs'

const hash = s => createHash('sha256').update(s).digest('hex')
const blob = Buffer.concat([Buffer.from('0000000b7373682d6564323535313900000020','hex'),Buffer.alloc(32,1)])
const key = 'SHA256:'+createHash('sha256').update(blob).digest('base64').slice(0,-1)
const identity = {name:'sample',key,instanceId:'object-a',generation:'first',ticket:'test',pin:hash('pin')}
const receipt = {...identity,command:'/usr/bin/openshell',gateway:'demo'}
const script = "exec /usr/bin/python3 -I -c '"+readFileSync(new URL('./seat-store.py',import.meta.url),'utf8')+"'"
const command = (op,signal) => ({script,stdin:JSON.stringify([hash('token'),op,null]),signal})

test('only the original published public key is admitted',()=>{
  const path = fileURLToPath(new URL('./original-key.mjs',import.meta.url))
  const alias = 'openshell-sample.default'
  function check(data,reason='HOSTNAME'){
    return spawnSync(process.execPath,[path,alias,key,reason,data.toString('base64')],{encoding:'utf8'})
  }
  assert.equal(check(blob).stdout,alias+' ssh-ed25519 '+blob.toString('base64')+'\n')
  assert.equal(check(blob,'ORDER').stdout,'')
  const other = Buffer.from(blob)
  other[48]++
  assert.notEqual(check(other).status,0)
  assert.equal(check(other).stdout,'')
  assert.notEqual(check(blob,'ADDRESS').status,0)
})
test('fixed subsystem; no reconnect, proxy option or shell injection',()=>{
  const options = originalArgs(receipt,'/tmp/test')
  assert.deepEqual(options.slice(-3),['-s','sandbox','openshell-main'])
  assert.ok(options.includes('ConnectionAttempts=1') && options.includes('ControlPath=none'))
  assert.ok(options.includes('StrictHostKeyChecking=yes'))
  assert.ok(options.some(v=>v.startsWith('KnownHostsCommand=') && v.includes(key)))
  assert.ok(!options.join(' ').includes('sandbox connect'))
  for(const bad of [{name:'sample;foo'},{gateway:'-x'},{command:'/tmp/foo bar'},{key:key+' %k'}])
    assert.throws(()=>originalArgs({...receipt,...bad},'/tmp/test'))
})
const boot = hash('guest')
const hello = {ready:true,ticket:hash(identity.ticket),pin:identity.pin,boot}
function harness(fault){
  let n = 0, opens = 0, failed = 0
  const sent = []
  const abort = new AbortController()
  const start = () => connectOriginal(receipt,async()=>{
    n++
    const field = n===2 && ['instanceId','generation','key','ticket','name','pin'].includes(fault)
      ? fault : n===4 && fault==='late' ? 'generation' : null
    return field ? {...identity,[field]:'replacement'} : {...identity}
  },undefined,()=>{
    opens++
    return {exit:Promise.resolve(fault!=='exit'),fail(){failed++},async exchange(req){
      if(!req) return fault==='hello' ? {...hello,pin:hash('other')} : hello
      sent.push(req)
      if(fault==='lost') throw Error()
      if(fault==='abort') abort.abort()
      const answer = {...req,code:0,stderr:'',stdout:'"ok"',finished:true}
      if(['index','nonce','boot','stderr','code'].includes(fault)) answer[fault]='wrong'
      return answer
    }}
  })
  return {sent,start,abort,counts:()=>[opens,failed]}
}
for(const field of ['instanceId','generation','key','ticket','name','pin','hello']){
  test('reject changed '+field+' before store input',async()=>{
    const h=harness(field)
    await assert.rejects(h.start())
    assert.deepEqual(h.counts(),[1,1])
    assert.equal(h.sent.length,0)
  })
}
for(const fault of ['index','nonce','boot','stderr','code','late','lost','abort']){
  test(fault+' invalidates the original process without reconnecting',async()=>{
    const h=harness(fault), a=await h.start()
    await assert.rejects(a.runShellCommand(command('init',h.abort.signal)))
    await assert.rejects(a.runShellCommand(command('init')))
    assert.equal(h.sent.length,1)
    assert.equal(h.counts()[0],1)
  })
}
test('no shell or premature release',async()=>{
  for (const op of [x=>x.finish(),x=>x.runShellCommand({...command('init'),script:'another'}),
                      x=>x.runShellCommand(command('stage'))]){
    const h=harness(), a=await h.start()
    await assert.rejects(op(a))
    assert.equal(h.sent.length,0)
  }
})
test('one connection through disposal, require clean exit',async()=>{
  for(const fault of [null,'exit']){
    const h=harness(fault),a=await h.start()
    for(const op of ['init','stage','sign','decide','dispose']) await a.runShellCommand(command(op))
    if(fault) await assert.rejects(a.finish())
    else await a.finish()
    await assert.rejects(a.finish())
    assert.equal(h.sent.length,6)
    assert.equal(h.counts()[0],1)
  }
})
