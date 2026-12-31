// #33. Host-side transport only. Not a tool, an attestation or a launcher.
import { createHash, randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
const hash = v => createHash('sha256').update(v).digest('hex')
const text = v => typeof v === 'string' && v.length && v.trim() === v && v.isWellFormed() && !v.includes('\0')
const check = ok => { if (!ok) throw Error('Original process unavailable') }
const hex = v => text(v) && /^[a-f0-9]{64}$/.test(v)
const literal = v => text(v) && /^\/[a-zA-Z0-9._/-]+$/.test(v) && !v.split('/').includes('..')
const validator = fileURLToPath(new URL('./original-key.mjs',import.meta.url))
const store = readFileSync(new URL('./seat-store.py',import.meta.url),'utf8')
const expectedScript = "exec /usr/bin/python3 -I -c '" + store + "'"

// Never use sandbox connect (may reconnect), a control socket, or a login
// shell. OpenShell's proxy uses its authenticated gateway and its own pin.
// OpenSSH trusts only the separate, creation-bound KnownHostsCommand above.
export function originalArgs({command,gateway,name,key}, directory) {
  check([command,directory,validator,process.execPath].every(literal))
  check([name,gateway].every(x => text(x) && /^[a-z0-9][a-z0-9-]{0,62}$/.test(x)))
  check(text(key) && /^SHA256:[A-Za-z0-9+/]{43}$/.test(key))
  const alias = 'openshell-' + name + '.default'
  const proxy = [command,'ssh-proxy','--gateway-name',gateway,'--name',name,
    '--workspace','default','--known-hosts',join(directory,'relay')].join(' ')
  const gate = [process.execPath,validator,alias,key,'%I','%K'].join(' ')
  return ['-F','/dev/null','-T',...[
    'BatchMode=yes','ControlMaster=no','ControlPath=none','ConnectionAttempts=1',
    'ConnectTimeout=8','ServerAliveInterval=5','ServerAliveCountMax=2','IdentityAgent=none',
    'IdentitiesOnly=yes','PreferredAuthentications=none','ClearAllForwardings=yes',
    'ForwardAgent=no','StrictHostKeyChecking=yes','VerifyHostKeyDNS=no','UpdateHostKeys=no',
    'GlobalKnownHostsFile=/dev/null','UserKnownHostsFile=/dev/null','CheckHostIP=no',
    'HostKeyAlgorithms=ssh-ed25519','HostKeyAlias='+alias,'KnownHostsCommand='+gate,
    'ProxyCommand='+proxy
  ].flatMap(option => ['-o',option]),'-s','sandbox','openshell-main']
}

function pipe(original) {
  const directory = mkdtempSync(join(tmpdir(),'ib33-'))
  let child
  const cleanup = () => rmSync(directory,{recursive:true,force:true})
  try {
    child = spawn('/usr/bin/ssh',originalArgs(original,directory),
      {env:{PATH:'/usr/bin:/bin',HOME:process.env.HOME},stdio:['pipe','pipe','pipe']})
  } catch (error) { cleanup(); throw error }
  let pending, buf = Buffer.alloc(0), bad = false
  function fail() {
    bad = true
    pending?.reject(Error('Process disconnected'))
    pending = undefined
    if (child.exitCode === null) child.kill()
  }
  child.on('error',fail)
  for (const stream of [child.stdin,child.stdout,child.stderr]) stream.on('error',fail)
  child.stderr.resume()
  child.stdout.on('data',chunk => {
    if (!pending || buf.length+chunk.length > 65536) return fail()
    buf = Buffer.concat([buf,chunk])
    const newline = buf.indexOf(10)
    if (newline < 0) return
    if (newline !== buf.length-1) return fail()
    try { pending.resolve(JSON.parse(buf.toString('utf8'))) } catch { return fail() }
    pending = undefined
    buf = Buffer.alloc(0)
  })
  const exit = new Promise(resolve => child.once('close',code => {
    if (pending || buf.length) fail()
    try { cleanup() } catch { bad = true }
    resolve(!bad && code === 0)
  }))
  return {
    fail,exit,
    exchange(data) {
      check(!bad && !pending && child.exitCode === null && !child.killed)
      return new Promise((resolve,reject) => {
        pending = {resolve,reject}
        if (data) child.stdin.write(JSON.stringify(data)+'\n')
      })
    }
  }
}

// The host supplies the verified create receipt, the first Ready generation
// and a fresh authenticated observation function. No arbitrary exec input.
// Only a single live channel carries the handshake, each store operation,
// and the final request for the main process itself to exit.
export async function connectOriginal(receipt, observe, signal, open = pipe) {
  const r = Object.freeze({...receipt})
  const {instanceId,generation,key,ticket,pin,name} = r
  check([instanceId,generation,key,ticket,name].every(text) && hex(pin) && instanceId !== name)
  const identity = {instanceId,generation,key,name,ticket,pin}
  let closed = false, busy = false, index = 0, disposed = false, stream, boot
  const end = () => { closed = true; stream?.fail() }
  async function run(action, deadline, parent) {
    check(!closed && !busy)
    busy = true
    const timeout = AbortSignal.timeout(deadline)
    const stop = parent ? AbortSignal.any([timeout,parent]) : timeout
    let abort
    try {
      stop.throwIfAborted()
      const cancel = new Promise((_,reject) => {
        abort = () => { end(); reject(Error('Process interrupted')) }
        stop.addEventListener('abort',abort,{once:true})
      })
      const value = await Promise.race([action(),cancel])
      stop.throwIfAborted()
      return value
    } catch {
      end()
      throw Error('Original process unavailable')
    } finally {
      if (abort) stop.removeEventListener('abort',abort)
      busy = false
    }
  }
  async function current() {
    check(!closed && isDeepStrictEqual(await observe(),identity) && !closed)
  }
  await run(async () => {
    await current()
    stream = open(r)
    const hello = await stream.exchange()
    check(hello?.ready === true && hello.ticket === hash(ticket) && hello.pin === pin && hex(hello.boot))
    boot = hello.boot
    await current()
  },11000,signal)
  async function send(input) {
    await current()
    const nonce = randomBytes(32).toString('hex')
    const reply = await stream.exchange({index:++index,boot,nonce,...input})
    check(!closed && reply?.index === index && reply.nonce === nonce && reply.boot === boot)
    return reply
  }
  return Object.freeze({
    async runShellCommand({script,stdin,signal}) {
      return run(async () => {
        check(!disposed && script === expectedScript && text(stdin) && Buffer.byteLength(stdin)<32768)
        const args = JSON.parse(stdin)
        check(Array.isArray(args) && args.length === 3 && hex(args[0]))
        const op = args[1]
        check(index === 0 ? op === 'init' : op === 'dispose' ||
          (index === 1 ? op === 'stage' : index < 8 && ['sign','decide'].includes(op)))
        const result = await send({stdin})
        check(result.code === 0 && result.stderr === '' && text(result.stdout.trim()))
        await current()
        disposed = op === 'dispose'
        return {code:0,stdout:Buffer.from(result.stdout),stderr:Buffer.alloc(0)}
      },3500,signal)
    },
    async finish() {
      return run(async () => {
        check(disposed && (await send({finish:true})).finished === true)
        closed = true
        check(await stream.exit === true)
      },8000)
    },
    abandon:end
  })
}
