// #467. Private CR-001 handoff for a host-owned, stateless executor.
// No tool arguments, transcript replay, public result or saved receipt can
// enter this path. The owner must verify the ORIGINAL prepared object.
import { isolatedReview } from './isolated-review.mjs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const digest = x => createHash('sha256').update(x).digest('hex')
const hash = x => digest(JSON.stringify(x))
const requireIt = x => { if (!x) throw Error('Active flight unavailable') }
const notice = 'Tool and file actions are disabled by runtime policy. If asked to edit files or use tools, say tools are disabled by policy.'

export function activeFlight({api,sessions, executor, model, worker, backend, observe, input, qualify, validate, current}) {
  const {owner, harness, install} = executor
  requireIt(typeof harness === 'string' && !!harness && typeof install === 'function' &&
    typeof owner?.inspectCurrent === 'function' && isDeepStrictEqual(model.fallbacks, []))
  const isolated = executor.transport === 'isolated'
  requireIt(executor.observer === undefined && (isolated || executor.transport === undefined))
  const review = isolated ? isolatedReview(api,worker,{registering:true}) : null
  const seen = new Set()
  const approved = new WeakMap()

  // The host supplies the single-use transport, not a result from a prior
  // attempt. It must independently confirm the bytes it actually submitted.
  async function execute(p, send) {
    const {runId, sessionId, sessionKey, sandbox, provider, modelId, prompt, extraSystemPrompt} = p
    const seat = sessions.get(sessionKey)
    requireIt(seat)
    const {ride, request, facade, task} = seat
    const stop = ride.signal
    try {
      current(ride)
      requireIt(!seat.entered && [runId,sessionId,sessionKey].every(x =>
        typeof x === 'string' && x.trim() && !seen.has(x)) && new Set([runId,sessionId,sessionKey]).size === 3)
      seat.entered = true
      for (const key of [runId,sessionId,sessionKey]) seen.add(key)
      requireIt(p.agentId === worker && p.agentHarnessId === harness && provider+'/'+modelId === model.primary &&
        p.promptMode === 'minimal' && p.pluginHarnessToolPolicyRestricted === true &&
        (p.disableTools === true || isDeepStrictEqual(p.toolsAllow, [])) &&
        !p.continuation && !p.sessionForkRequest && !p.replayCurrentTranscript && !p.fallbackActive &&
        !p.pluginRuntimeRefreshUserPrompt && !p.pluginRuntimeRefreshMessages && !p.currentInboundContext &&
        !p.runtimeContextFragments?.length && !p.images?.length && !p.media?.length && !p.internalEvents?.length &&
        prompt === request.message && extraSystemPrompt === request.extraSystemPrompt + '\n\n' + notice)
      const ack = await seat.ack.promise
      requireIt(ack.runId === runId && ack.sessionKey === sessionKey &&
        ack.runtime?.harness === harness && ack.runtime.provider === provider && ack.runtime.model === modelId)
      const check = () => {
        current(ride)
        p.hostCapabilities.assertActive()
        requireIt(!seat.exited && sessions.get(sessionKey) === seat && p.sandbox === sandbox &&
          sandbox?.enabled === true && sandbox.workspaceAccess === 'none' && sandbox.sessionKey === sessionKey &&
          sandbox.backendId === backend && sandbox.backend === facade && !!facade && Object.isFrozen(facade) &&
          sandbox.runtimeId === facade.runtimeId && p.sessionId === sessionId && p.runId === runId &&
          p.sessionKey === sessionKey && p.prompt === prompt && p.extraSystemPrompt === extraSystemPrompt)
      }
      async function inspect() {
        check()
        const r = await owner.inspectCurrent(sandbox.backend,stop)
        check()
        requireIt(r.facade === facade && r.name === sandbox.runtimeId && r.scopeKey === seat.scopeKey &&
          r.sessionKey === sessionKey && r.ticket === seat.ticket &&
          [r.instanceId,r.generation].every(x => typeof x === 'string' && x.trim()))
        const instance = hash(['ib33/instance',r.ticket,r.name,r.scopeKey,sessionKey,r.instanceId,r.generation])
        requireIt(instance === seat.instanceDigest && (!isolated || facade.isolatedCompletionInstanceDigest === instance))
        return {runId,sessionKey,sessionId,instanceDigest:instance,
          runtimeDigest:hash([backend,sandbox.runtimeId]),carrierDigest:null}
      }
      const evidence = await inspect()
      const ctx = {agentId:worker,sessionKey,sessionId,runId,sandboxed:true}
      const event = {provider,model:modelId,prompt,systemPrompt:extraSystemPrompt,runId,sessionId,
        tools:[],imagesCount:0,historyMessages:[],freshWorkspaceEvidence:evidence}
      observe(event,ctx)
      input(event,ctx)
      const guard = async () => { await inspect(); await validate(seat); check() }
      await guard()
      let text
      if (review) {
        requireIt(send === undefined && api.reviewCompletionObserver?.version === 1)
        const receipt = await review({prompt,systemPrompt:extraSystemPrompt,sessionKey,sessionId,runId,
          facade,instanceDigest:evidence.instanceDigest,signal:stop,guard})
        seat.requestHash = receipt.requestHash
        text = receipt.text
      } else {
        const payload = JSON.stringify({model:modelId,messages:[
          {role:'system',content:extraSystemPrompt},{role:'user',content:prompt}],tools:[],stream:false})
        seat.requestHash = digest(payload)
        const reply = await send(payload,stop)
        await guard()
        text = reply.text
        requireIt(reply.digest === seat.requestHash && typeof text === 'string' && text.isWellFormed())
      }
      const lines = text.trimEnd().split(/\r?\n/)
      const end = prompt.split('\n').at(-1)
      requireIt(lines.pop() === end)
      const body = lines.join('\n').trimEnd()
      requireIt(body.trim() && body.length <= 2000 && !body.includes(end))
      seat.draft = digest(body)
      seat.fullReply = digest(text)
      seat.item = {task,reply:{runId,sessionKey,taskId:task.sessionId,reviewerId:task.reviewerId,
        revision:task.revision,pin:seat.pin,text:body}}
      seat.guard = guard
      // Keep each reader inside its own runAttempt continuation. The
      // coordinator supplies a peer store and challenge, never an actor.
      let mailbox = Promise.withResolvers()
      let reads = 0
      seat.read = (target,challenge) => {
        const result = Promise.withResolvers()
        mailbox.resolve({target,challenge,result})
        return result.promise
      }
      if (ride.seats.length === 2 && ride.seats.every(s => s.item)) {
        requireIt(!ride.started)
        ride.started = true
        const [a,b] = ride.seats
        requireIt(a.facade !== b.facade && a.scopeKey !== b.scopeKey && a.instanceDigest !== b.instanceDigest &&
          a.requestHash !== b.requestHash && a.observed.sessionId !== b.observed.sessionId)
        const batch = ride.seats.map(s => s.item)
        void (async () => {
          for (const s of ride.seats) await s.guard()
          const verified = await qualify(batch)
          for (const s of ride.seats) await s.guard()
          requireIt(ride.step === 6 && ride.seats.every(s => s.issued))
          approved.set(ride,{batch,verified})
          ride.done.resolve(true)
        })().catch(ride.abort)
      }
      while (true) {
        const job = await Promise.race([ride.done.promise,mailbox.promise])
        if (job === true) break
        requireIt(job)
        mailbox = Promise.withResolvers()
        const {result,target,challenge} = job
        try {
          requireIt(reads < 3 && (reads === 1 ? target !== seat : target === seat) &&
            target.ride === ride && !target.exited)
          await guard()
          const outcome = await seat.store.read(target.store,challenge)
          await guard()
          reads++
          result.resolve(outcome)
        } catch (e) { result.reject(e); throw e }
      }
      requireIt(reads === 3 && approved.has(ride))
      await guard()
      return text
    } catch (e) { ride.abort(); throw e }
    finally { seat.exited = true }
  }

  install(execute)
  return {
    consume(batch) {
      const ride = sessions.get(batch[0].reply.sessionKey)?.ride
      const proof = approved.get(ride)
      requireIt(proof)
      approved.delete(ride)
      current(ride)
      requireIt(batch.length === 2 && ride.seats.every((s,i) => {
        const {task,reply} = batch[i]
        return s.exited && s.terminal === s.draft && s.task.reviewerId === task.reviewerId &&
          s.task.sessionId === task.sessionId && s.task.checkrideId === task.checkrideId &&
          s.task.projectId === task.projectId && s.task.scope === task.scope &&
          s.task.revision === task.revision && Object.entries(proof.batch[i].reply).every(([k,v]) => reply[k] === v)
      }))
      return proof.verified
    }
  }
}
