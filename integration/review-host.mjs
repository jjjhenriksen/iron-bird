// Trusted host code. No credentials, handles, session IDs or findings are
// returned to a model. The sandbox is acquired by the reviewer's own setup,
// not constructed from a caller-provided actor or a second lookup by name.
import { createHash, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { registerReviewBackend } from './review-backend.mjs'
import { activeFlight } from './active-flight.mjs'
import { instanceCustody } from './instance-custody.mjs'
import { createSeatStore } from './seat-store.mjs'

const worker = 'iron-bird-reviewer'
const backend = 'iron-bird-review'
const hash = value => createHash('sha256').update(value).digest('hex')
const text = x => typeof x === 'string' && x.trim() === x && x.length > 0 && x.isWellFormed()
const ensure = ok => { if (!ok) throw Error('Reviewer workspace unavailable') }

async function limited(work, ms, abort) {
  let timer
  try {
    return await Promise.race([work, new Promise((_,reject) => {
      timer = setTimeout(() => { abort(); reject(Error('Reviewer deadline expired')) },ms)
    })])
  } finally { clearTimeout(timer) }
}

export function registerReviewHost(api, sdk, qualification = false, active) {
  ensure(!active || qualification)
  const custody = qualification ? instanceCustody(active ? active.executor.owner : api.reviewInstanceOwner) : null
  const policy = structuredClone(api.pluginConfig)
  const host = api.runtime.subagent
  const session = api.runtime.agent.session
  const cfg = api.config.agents.entries[worker]
  ensure(api.registrationMode === 'full' && api.lifecycle?.registerRuntimeLifecycle &&
    policy.connected === true && policy.sharedReviewer === true && policy.allowLaunch === true &&
    policy.required.length === 2 && new Set(policy.required).size === 2 &&
    cfg.sandbox.backend === backend && cfg.sandbox.scope === 'session' &&
    cfg.sandbox.mode === 'all' && cfg.sandbox.workspaceAccess === 'none' &&
    cfg.tools.deny.includes('*') && cfg.tools.sandbox.tools.deny.includes('*') &&
    api.config.plugins.entries['iron-bird-review-board'].hooks.allowConversationAccess === true &&
    typeof host.getCurrentExecution === 'function' && typeof session.getSessionEntryAsync === 'function')
  const remote = api.config.plugins.entries.openshell?.config
  // OpenShell otherwise enables automatic provider credentials by default.
  ensure(remote?.mode === 'remote' && remote.autoProviders === false &&
    (remote.providers === undefined || (Array.isArray(remote.providers) && remote.providers.length === 0)))
  const stateDir = api.runtime.state.resolveStateDir()
  ensure(isAbsolute(stateDir))
  const directory = join(stateDir,'iron-bird-review-leases')
  mkdirSync(directory,{mode:0o700,recursive:true})
  const st = lstatSync(directory)
  ensure(st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077))
  // A restart loses handle/key ownership. A digest is for reconciliation
  // only, never authority to adopt, retry or delete a runtime by name.
  ensure(readdirSync(directory).length === 0)
  function recordLease(seat, ticket) {
    const path = join(directory,seat.runtimeDigest+'.pending')
    const record = JSON.stringify({runtimeDigest:seat.runtimeDigest,startedAt:new Date().toISOString(),
      ...(ticket ? {ticketHash:hash(ticket),sessionHash:hash(seat.sessionKey)} : {})})
    writeFileSync(path,record,{flag:'wx',mode:0o600,flush:true})
    // Never overwrite the original intent, including after a late create.
    // The host must independently retain its matching create receipt.
    let created
    seat.recordInstance = instanceDigest => {
      ensure(ticket && !created && /^[a-f0-9]{64}$/.test(instanceDigest))
      created = JSON.stringify({ticketHash:hash(ticket),instanceDigest})
      writeFileSync(path+'.created',created,{flag:'wx',mode:0o600,flush:true})
    }
    return () => {
      ensure(lstatSync(path).isFile() && readFileSync(path,'utf8') === record)
      if (ticket) {
        ensure(created && lstatSync(path+'.created').isFile() &&
          readFileSync(path+'.created','utf8') === created)
        unlinkSync(path+'.created')
      }
      unlinkSync(path)
    }
  }
  const rides = new Map()
  // At most 64 launch IDs per registration. Forget sensitive seat state,
  // not an uncertain outcome, when a ride has finished its cleanup.
  const settlements = new Map()
  const sessions = new Map()
  const used = new Set()
  const runtimes = new Set()
  let offline = false
  const current = ride => ensure(!offline && !ride.signal.aborted && performance.now() < ride.end)
  const entry = sessionKey => session.getSessionEntryAsync({agentId:worker,sessionKey,readConsistency:'latest'})

  // A setup may complete after its launch has timed out. Retain the cleanup
  // obligation independently of the SDK acknowledgement.
  function admit(sessionKey) {
    const seat = sessions.get(sessionKey)
    ensure(seat && !seat.claimed)
    current(seat.ride)
    seat.claimed = true
    return async (handle,release,scopeKey,facade) => {
      const { ride } = seat
      current(ride)
      ensure(!seat.attaching && text(handle.runtimeId) && !runtimes.has(handle.runtimeId))
      runtimes.add(handle.runtimeId)
      seat.runtimeDigest = hash(JSON.stringify([backend,handle.runtimeId]))
      seat.attaching = (async () => {
        const ticket = custody ? randomUUID() : undefined
        if (active) Object.assign(seat,{facade,ticket,scopeKey})
        seat.complete = recordLease(seat,ticket)
        const channel = custody ? await custody.attach(handle,{ticket,sessionKey,scopeKey,facade},
          seat.recordInstance,ride.signal) : handle
        if (custody) seat.instanceDigest = channel.instanceDigest
        current(ride)
        const store = await createSeatStore(channel,ride.signal)
        seat.store = store
        seat.release = release
        current(ride)
        ensure(!ride.seats.some(s => s !== seat && s.store?.publicKey === store.publicKey))
      })()
      await seat.attaching
      return seat.instanceDigest
    }
  }
  function observe(event,ctx) {
    const seat = sessions.get(ctx.sessionKey)
    if (!seat) return
    const { ride } = seat
    try {
      current(ride)
      // Even an empty input and a true sandbox flag cannot identify the
      // runtime that prepared this request. Require the host projection.
      const evidence = event.freshWorkspaceEvidence
      ensure(seat.store && !seat.observed && ctx.agentId === worker &&
        text(ctx.runId) && ctx.runId === event.runId && text(ctx.sessionId) &&
        ctx.sessionId === event.sessionId && event.prompt === seat.request.message &&
        Array.isArray(event.tools) && !event.tools.length && event.imagesCount === 0 &&
        Array.isArray(event.historyMessages) && event.historyMessages.length <= 1 &&
        event.provider+'/'+event.model === cfg.model.primary &&
        typeof event.systemPrompt === 'string' && event.systemPrompt.includes(seat.request.extraSystemPrompt))
      const carrier = event.historyMessages.length ? hash(JSON.stringify(event.historyMessages[0])) : null
      ensure(evidence?.sessionKey === seat.sessionKey && evidence.sessionId === ctx.sessionId &&
        evidence.runId === ctx.runId && evidence.runtimeDigest === seat.runtimeDigest &&
        evidence.carrierDigest === carrier)
      if (custody) ensure(text(seat.instanceDigest) && evidence.instanceDigest === seat.instanceDigest)
      seat.observed = Object.freeze({sessionId:ctx.sessionId,runId:ctx.runId,carrier})
    } catch { ride.abort() }
  }
  async function validate(seat) {
    current(seat.ride)
    const {sessionKey,runId,observed} = seat
    ensure(seat.store && runId && observed?.runId === runId)
    const row = await entry(sessionKey)
    ensure(row?.sessionId === observed.sessionId && row.archivedAt == null &&
      row.pluginOwnerId === 'iron-bird-review-board' && row.sandboxMode !== 'off')
    const lifecycleRevision = row.lifecycleRevision ?? null
    const execution = await host.getCurrentExecution({
      sessionKey,sessionId:row.sessionId,lifecycleRevision,taskRunId:runId
    })
    current(seat.ride)
    ensure(execution?.runId === runId && Number.isSafeInteger(execution.generation) && execution.generation >= 0)
    const generation = JSON.stringify([lifecycleRevision,execution.generation])
    seat.generation ??= generation
    ensure(seat.generation === generation)
  }
  async function validatePair(ride) {
    const [a,b] = ride.seats
    ensure(a && b && a.runId !== b.runId && a.observed?.sessionId !== b.observed?.sessionId &&
      a.store?.publicKey !== b.store?.publicKey && a.runtimeDigest !== b.runtimeDigest)
    await Promise.all(ride.seats.map(validate))
    current(ride)
  }

  function provision({task:input,pin}) {
    custody?.available()
    const task = Object.freeze(structuredClone(input))
    const id = task.checkrideId
    const taskId = task.sessionId
    ensure(!offline && text(id) && text(taskId) && pin === policy.pin &&
      task.projectId === policy.projectId && task.revision === policy.revision &&
      task.scope === policy.scope && policy.required.includes(task.reviewerId))
    if (!rides.has(id)) {
      ensure(!used.has(id) && used.size < 64)
      used.add(id)
      const controller = new AbortController()
      const abort = () => controller.abort()
      const timer = setTimeout(() => {
        void dispose(id).catch(() => api.logger?.warn('Reviewer workspace cleanup unconfirmed.'))
      },300000).unref()
      rides.set(id,{seats:[],timer,signal:controller.signal,abort,end:performance.now()+300000,
        challenges:new Set(),step:0})
      if (active) {
        const ride = rides.get(id)
        ride.done = Promise.withResolvers()
        ride.signal.addEventListener('abort', () => {
          ride.done.resolve(false)
          for (const s of ride.seats) s.ack.resolve(null)
        },{once:true})
      }
    }
    const ride = rides.get(id)
    current(ride)
    ensure(ride.seats.length < 2 && !ride.seats.some(s =>
      s.task.reviewerId === task.reviewerId || s.task.sessionId === taskId))
    const seat = {ride,task,workspaceId:randomUUID()}
    if (active) Object.assign(seat,{pin,ack:Promise.withResolvers()})
    ride.seats.push(seat)
    const peer = () => ride.seats.find(s => s !== seat)
    const run = async input => {
      current(ride)
      const request = structuredClone(input)
      const {sessionKey,message} = request
      const packet = JSON.parse(message.split('\n')[1])
      ensure(!seat.request && !sessions.has(sessionKey) &&
        /^agent:iron-bird-reviewer:subagent:[a-f0-9-]{36}$/.test(sessionKey) &&
        request.disableTools === true && request.deliver === false && request.lightContext === true &&
        request.promptMode === 'minimal' && text(request.extraSystemPrompt) &&
        packet.taskId === taskId && packet.reviewerId === task.reviewerId &&
        packet.revision === task.revision && packet.scope === task.scope &&
        packet.pin === pin && hash(packet.snapshot) === pin)
      seat.request = request
      seat.sessionKey = sessionKey
      sessions.set(sessionKey,seat)
      ensure(await entry(sessionKey) === undefined)
      current(ride)
      // Forward only the fixed launch surface. No tool grants or model overrides.
      custody?.available()
      const ack = await limited(host.run({sessionKey,message,extraSystemPrompt:request.extraSystemPrompt,
        disableTools:true,deliver:false,lightContext:true,promptMode:'minimal',
        idempotencyKey:request.idempotencyKey}),60000,ride.abort)
      ensure(ack.sessionKey === sessionKey && text(ack.runId))
      seat.runId = ack.runId
      if (active) seat.ack.resolve(ack)
      current(ride)
      return {runId:seat.runId,sessionKey}
    }
    const waitForRun = async ({runId,timeoutMs}) => {
      current(ride)
      ensure(runId && seat.runId === runId && !seat.terminal && !seat.waiting &&
        Number.isSafeInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 120000)
      seat.waiting = true
      const result = await limited(host.waitForRun({runId,timeoutMs}),timeoutMs+2000,ride.abort)
      seat.waiting = false
      current(ride)
      if (result.status === 'ok') {
        ensure(result.runId === runId && result.terminalReply?.disposition === 'visible')
        if (active) ensure(seat.exited && hash(result.terminalReply.text) === seat.fullReply)
        const lines = result.terminalReply.text.trimEnd().split(/\r?\n/)
        ensure(lines.pop() === seat.request.message.split('\n').at(-1))
        seat.terminal = hash(lines.join('\n').trimEnd())
      }
      return result
    }
    async function stageFinding(value) {
      const {sessionKey,runId,text:body,marker} = structuredClone(value)
      ensure(!seat.binding && !seat.staging && seat.runId === runId && seat.sessionKey === sessionKey &&
        value.taskId === taskId && text(marker) && hash(body) === (active ? seat.draft : seat.terminal))
      if (active) {
        ensure(!seat.terminal && !seat.exited && !peer().exited)
        await seat.guard()
      }
      seat.staging = true
      await validatePair(ride)
      const binding = Object.freeze({taskId,sessionKey,runId,sessionId:seat.observed.sessionId,
        workspaceId:seat.workspaceId,contextId:active ? seat.requestHash : randomUUID(),checkrideId:id,pin,
        sealed:false,historyExposed:false})
      await seat.store.stage({binding,text:body,marker,peerKey:peer().store.publicKey})
      await validatePair(ride)
      seat.binding = binding
      return binding
    }
    async function readFinding({targetTaskId,challenge}) {
      const [a,b] = ride.seats
      const [actor,target] = [[a,a],[b,b],[a,b],[b,a],[a,a],[b,b]][ride.step] ?? []
      ensure(!ride.busy && actor === seat && target?.task.sessionId === targetTaskId &&
        a.binding && b.binding && text(challenge) && !ride.challenges.has(challenge))
      ride.busy = true
      ride.challenges.add(challenge)
      await validatePair(ride)
      if (active) await target.guard()
      const result = active ? await actor.read(target,challenge) : await actor.store.read(target.store,challenge)
      if (active) await target.guard()
      await validatePair(ride)
      const observation = {actor:taskId,target:targetTaskId,challenge,checkrideId:id,
        historyExposed:false,sealed:false,observedActor:actor.binding,observedTarget:target.binding}
      if (result.status === 'denied') {
        ensure(actor !== target && /^[a-f0-9]{64}$/.test(result.denialHash))
        seat.denial = {challenge,denialHash:result.denialHash,deniedAt:new Date().toISOString()}
      } else ensure(actor === target && result.status === 'read' && text(result.marker))
      ride.step++
      ride.busy = false
      return result.status === 'denied' ? {...observation,status:'denied'} : {...observation,...result}
    }
    async function denialReceipt({challenge}) {
      ensure(ride.step === 6 && !seat.issued && challenge && seat.denial?.challenge === challenge)
      seat.issued = true
      await validatePair(ride)
      const {denialHash,deniedAt} = seat.denial
      return {challenge,observedActor:seat.binding,receipt:{taskId,reviewerId:task.reviewerId,
        revision:task.revision,pin,fresh:true,readOnly:true,isolated:true,peerAccess:'denied',
        denialHash,deniedAt,runHash:hash(seat.runId),sessionHash:hash(seat.sessionKey)}}
    }
    return Object.freeze({agentId:worker,workspaceId:seat.workspaceId,
      subagent:Object.freeze({run,waitForRun}),stageFinding,readFinding,denialReceipt,
      verifyRuntimeContext({sessionKey,sessionId,runId,digest}) {
        current(ride)
        return seat.sessionKey === sessionKey && seat.runId === runId &&
          seat.observed?.sessionId === sessionId && text(digest) && seat.observed.carrier === digest
      }})
  }

  // Private qualification only: an original reviewer may answer one
  // post-reveal challenge. Never reopen a store or reuse launch authority.
  let answering = false
  const released = new Map()
  async function response(challengeId, run) {
    ensure(!answering && !offline && qualification && active && custody && text(challengeId))
    const challenge = active.challenge(challengeId)
    const prior = released.get('safety')
    ensure(prior && released.size === 2 && challenge.checkrideId === prior.task.checkrideId &&
      challenge.findingId === 'label' && challenge.pin === policy.pin && typeof run === 'function')
    answering = true
    const {sessionKey,sessionId,revision,runId,task} = prior
    const controller = new AbortController()
    const id = randomUUID()
    const abort = () => controller.abort()
    const ride = {seats:[],signal:controller.signal,abort,end:performance.now()+115000}
    const seat = {ride,sessionKey,task:{...task,checkrideId:id},workspaceId:randomUUID()}
    const check = async () => {
      current(ride)
      ensure(active.challenge(challengeId).commitment === challenge.commitment)
      const e = await entry(sessionKey)
      ensure(e?.sessionId === sessionId && (e.lifecycleRevision ?? null) === revision &&
        e.pluginOwnerId === 'iron-bird-review-board' && e.archivedAt == null)
      current(ride)
    }
    await check()
    ensure(!sessions.has(sessionKey) && !rides.has(id) && !used.has(id))
    used.add(id)
    ride.seats.push(seat)
    rides.set(id,ride)
    sessions.set(sessionKey,seat)
    ride.timer = setTimeout(abort,115000).unref()
    try {
      const result = await limited(run(Object.freeze({sessionKey,sessionId,runId,check,
        signal:ride.signal,originalHash:prior.originalHash,taskId:task.sessionId,
        assertHandle(facade) { current(ride); ensure(seat.store && seat.facade === facade) }
      })),110000,abort)
      await check()
      ensure(seat.store && seat.claimed && seat.facade && text(result))
      return result
    } finally {
      await dispose(id)
      released.clear()
    }
  }

  async function dispose(id) {
    if (settlements.has(id)) return settlements.get(id)
    const ride = rides.get(id)
    if (!ride) return
    const cleanup = Promise.resolve().then(async () => {
      const results = await Promise.allSettled(ride.seats.map(async s => {
        if (s.attaching) await s.attaching.catch(() => {})
        if (!s.store) return ensure(!s.attaching)
        // Only the original store can authorize removal of its runtime.
        await s.store.dispose()
        await s.release()
        s.complete()
        if (active?.executor.installResponse && !answering && s.issued && s.exited && s.terminal === s.draft) {
          const e = await entry(s.sessionKey)
          ensure(e?.sessionId === s.observed.sessionId && e.pluginOwnerId === 'iron-bird-review-board')
          released.set(s.task.reviewerId,{sessionKey:s.sessionKey,sessionId:e.sessionId,
            revision:e.lifecycleRevision ?? null,runId:s.runId,task:s.task,originalHash:s.terminal})
        }
      }))
      // Never retry a failed deletion on shutdown. Retire this provider
      // until the operator has reconciled the uncertain runtime.
      rides.delete(id)
      if (results.some(r => r.status === 'rejected')) {
        offline = true
        throw Error('Reviewer workspace cleanup unconfirmed')
      }
    })
    // A timeout is not cancellation. The original work remains responsible
    // for its own record; never run a second removal on a late completion.
    const settlement = limited(cleanup,25000,() => { offline = true })
    settlements.set(id,settlement)
    ride.abort()
    clearTimeout(ride.timer)
    for (const s of ride.seats) if (sessions.get(s.sessionKey) === s) sessions.delete(s.sessionKey)
    return settlement
  }
  const unregister = registerReviewBackend(api,sdk,admit,custody,active?.executor.reservations,
    active?.executor.transport === 'isolated')
  let retired
  function retire() {
    if (retired) return retired
    offline = true
    unregister()
    retired = Promise.all([...rides.keys()].map(dispose)).then(() => {})
    return retired
  }
  let pair
  try {
    if (active) {
      active.executor.installResponse?.(response)
      pair = activeFlight({...active,api,sessions,worker,backend,observe,validate,current,model:cfg.model})
      // Any outside input callback for these runs is an extra model input.
      api.on('llm_input',(_,ctx) => sessions.get(ctx.sessionKey)?.ride.abort())
    } else api.on('llm_input',observe)
    api.lifecycle.registerRuntimeLifecycle({id:'iron-bird-review-cleanup',dispose:retire,
      async cleanup({sessionKey,runId,reason}) {
        if (sessionKey === undefined && runId === undefined) return retire()
        const seat = sessions.get(sessionKey)
        if (seat && (reason === 'reset' || reason === 'delete')) await dispose(seat.task.checkrideId)
      }
    })
  } catch (error) {
    offline = true
    unregister()
    throw error
  }
  return Object.freeze({provision,dispose,...(pair ? {consume:pair.consume} : {})})
}
