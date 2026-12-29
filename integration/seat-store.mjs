// #33: the host transports signed requests. Only a target sandbox decides
// access. Neither a missing finding nor a failed command constitutes a denial.
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'

// Fixed program; even the directory token travels on stdin. The private key,
// original finding and replay records never leave this private directory.
import { readFileSync } from 'node:fs'
const program = readFileSync(new URL('./seat-store.py', import.meta.url), 'utf8')
if (program.includes("'")) throw Error('Unexpected shell delimiter')
const script = "exec /usr/bin/python3 -I -c '" + program + "'"


const active = new WeakMap()
const hash = x => createHash('sha256').update(x).digest('hex')
const valid = x => typeof x === 'string' && x.trim() && x.isWellFormed()
const requireIt = x => { if (!x) throw Error('Seat operation unavailable') }
function key(hex) {
  requireIt(typeof hex === 'string' && /^302a300506032b6570032100[0-9a-f]{64}$/.test(hex))
  return createPublicKey({key:Buffer.from(hex, 'hex'), format:'der', type:'spki'})
}
function authenticate(pub, message, signature) {
  requireIt(typeof signature === 'string' && /^[0-9a-f]{128}$/.test(signature) &&
    verify(null, Buffer.from(JSON.stringify(message)), pub, Buffer.from(signature, 'hex')))
}

export async function createSeatStore(handle, signal) {
  const token = randomBytes(32).toString('hex')
  const stop = new AbortController()
  const live = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal
  async function call(op, data, parent = live) {
    const deadline = new AbortController()
    // The initial operation also boots a lazy OpenShell backend.
    const timer = setTimeout(() => deadline.abort(), op === 'init' ? 55000 : 3500)
    const signal = parent ? AbortSignal.any([deadline.signal, parent]) : deadline.signal
    let interrupt
    try {
      signal.throwIfAborted()
      const aborted = new Promise((_,reject) => {
        interrupt = () => reject(Error('Seat command aborted'))
        signal.addEventListener('abort',interrupt,{once:true})
      })
      const result = await Promise.race([aborted, Promise.resolve().then(() => handle.runShellCommand({
        script, stdin:JSON.stringify([token,op,data]), signal, allowFailure:true
      }))])
      signal.throwIfAborted()
      requireIt(result.code === 0 && result.stderr.length === 0)
      return JSON.parse(result.stdout.toString('utf8'))
    } catch {
      throw Error('Seat operation unavailable')
    } finally {
      signal.removeEventListener('abort',interrupt)
      clearTimeout(timer)
    }
  }

  let cleanup, staging = false
  const row = { call, live }
  const store = {
    async stage({binding, text, marker, peerKey}) {
      requireIt(this === store && !staging && valid(text) && valid(marker) &&
        peerKey !== store.publicKey && Object.isFrozen(binding) &&
        binding.sealed === false && binding.historyExposed === false)
      key(peerKey)
      requireIt(['taskId','runId','sessionKey','sessionId','workspaceId','contextId','pin','checkrideId']
        .every(k => Object.hasOwn(binding,k) && valid(binding[k])))
      const fields = Object.keys(binding).sort().map(k => [k,binding[k]])
      requireIt(fields.every(([,v]) => v === false || valid(v)))
      const id = hash(JSON.stringify(fields))
      staging = true
      requireIt(await call('stage',[store.publicKey,peerKey,id,text,marker]) === 'staged')
      live.throwIfAborted()
      Object.assign(row,{id,peerKey,ride:binding.checkrideId,pin:binding.pin,
        finding:hash(text),marker:hash(marker)})
    },
    async read(target, challenge) {
      const dest = active.get(target)
      requireIt(this === store && active.has(store) && row.id && dest?.id && valid(challenge))
      requireIt(store === target || (row.ride === dest.ride && row.pin === dest.pin &&
        row.peerKey === target.publicKey &&
        dest.peerKey === store.publicKey && dest.id !== row.id))
      const both = AbortSignal.any([live, dest.live, AbortSignal.timeout(4500)])
      const request = ['ib33/read',store.publicKey,row.id,target.publicKey,dest.id,hash(challenge)]
      const signature = await call('sign',[request,null],both)
      authenticate(row.key,request,signature)
      const result = await dest.call('decide',[request,signature],both)
      both.throwIfAborted()
      requireIt(Array.isArray(result))
      const [status,receipt,marker] = result
      const decision = ['ib33/decision',request,signature,status]
      if (status === 'read') {
        requireIt(store === target && result.length === 3 && valid(marker) && hash(marker) === row.marker)
        authenticate(dest.key,[...decision,row.finding,row.marker],receipt)
        return {status,marker}
      }
      requireIt(status === 'denied' && store !== target && result.length === 2)
      authenticate(dest.key,decision,receipt)
      return {status,denialHash:hash(JSON.stringify([...decision,receipt]))}
    },
    async dispose() {
      active.delete(store)
      stop.abort()
      cleanup ??= call('dispose',store.publicKey,null).then(x => requireIt(x === 'disposed'))
      await cleanup
    }
  }
  live.throwIfAborted()
  // No second backend command on a failed/aborted init: it could provision
  // a new runtime, and we lack the key needed to confirm ownership anyway.
  store.publicKey = await call('init')
  row.key = key(store.publicKey)
  active.set(store,row)
  return Object.freeze(store)
}
