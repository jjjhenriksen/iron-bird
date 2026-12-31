// Owner-only connected launch. One coordinator per invocation, not per plugin
// startup. The public tool cannot supply credentials, hooks or receipts.
import { registerFlightDirection, armFlightDirection } from '../../integration/flight-direction.mjs'
import { createRequire } from 'node:module'
import { registerReviewHost } from '../../integration/review-host.mjs'
import { createHash } from 'node:crypto'
import { closeSync, lstatSync, mkdirSync, openSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { openBlackBox } from '../../packages/black-box/index.mjs'
import { qualifyFindings } from '../../integration/finding-leases.mjs'

const hash = x => createHash('sha256').update(x).digest('hex')
const text = x => typeof x === 'string' && x.trim().length > 0
const requireIt = x => { if (!x) throw Error('Connected review unavailable') }
const worker = 'iron-bird-reviewer'
function owner(ctx) {
  ctx.assertInvocationCurrent?.()
  // A local owner invocation may have no linked WebChat profile. Require
  // the trusted owner flag in both cases; never accept identity in arguments.
  const actor = ctx.requesterProfile?.id ?? ctx.requesterSenderId ?? ('session-owner:'+ctx.sessionId)
  requireIt(ctx.senderIsOwner === true && ctx.agentId !== worker &&
    [actor, ctx.agentId, ctx.sessionId, ctx.sessionKey, ctx.workspaceDir].every(text))
  return { actor:'owner:' + hash(actor),
    workspace:hash(JSON.stringify([actor,ctx.agentId,ctx.sessionKey,ctx.sessionId,ctx.workspaceDir])) }
}

// One exclusive file per ride. Never open a pre-existing journal as a fresh
// board, persist pre-seal text or reuse the launch-observer database.
function newJournal(api, policy, id) {
  const root = api.runtime.state.resolveStateDir()
  requireIt(isAbsolute(root))
  const dir = join(root, 'iron-bird-checkrides')
  mkdirSync(dir, { recursive:true, mode:0o700 })
  const st = lstatSync(dir)
  requireIt(st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o077))
  const key = hash(JSON.stringify([policy.projectId,policy.revision,policy.pin,id]))
  const path = join(dir, key + '.sqlite')
  closeSync(openSync(path, 'wx', 0o600))
  return openBlackBox({path})
}

async function bounded(promise, timeoutMs = 5000) {
  let timer
  try {
    return await Promise.race([promise,new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Execution unavailable')), timeoutMs)
    })])
  } finally { clearTimeout(timer) }
}

export function registerConnected(api, coordinatorFactory, register, qualification = false, flight) {
  const policy = structuredClone(api.pluginConfig)
  const attempted = new Set()
  const reviews = new Map()
  const pending = new Map()
  let retired = false, ownerSession
  if (flight) {
    requireIt(qualification)
    function revoke() {
      retired = true
      for (const review of reviews.values()) review.dispose()
    }
    api.lifecycle.registerRuntimeLifecycle({id:'iron-bird-flight-exercise',dispose:revoke,
      cleanup({sessionKey,runId,reason}) {
        if ((sessionKey === undefined && runId === undefined) ||
            (ownerSession && sessionKey === ownerSession && ['reset','delete'].includes(reason))) revoke()
      }})
  }
  // Host-only adapter, not a config object, tool argument or model response.
  // Bundled harnesses can load after a plugin registers. Pin the observer
  // itself now, but query its live producer at each decision boundary.
  const witnessed = flight?.executor?.transport === 'isolated'
  const observer = witnessed ? api.reviewCompletionObserver : undefined
  const missingReceipt = witnessed && (observer?.version !== 1 || !Object.isFrozen(observer) ||
    typeof observer.take !== 'function' || typeof observer.available !== 'function')
  function receiptReady() {
    if (!witnessed) return true
    try {
      return !missingReceipt && api.reviewCompletionObserver === observer && observer.available() === true
    } catch { return false }
  }
  const dedicated = api.config?.agents?.entries?.[worker]?.sandbox?.backend === 'iron-bird-review'
  let provider = api.reviewHost
  if (dedicated) {
    provider = undefined
    if (!missingReceipt && api.registrationMode === 'full') {
      try {
        const sdk = createRequire(import.meta.url)('openclaw/plugin-sdk/sandbox')
        const active = flight?.executor ? {
          executor:flight.executor,
          challenge(id) {
            const review = reviews.get(rideKey(flight.checkrideId))
            requireIt(!retired && review && review.challenged() && flight.finish && Date.now() < review.expiresAt)
            return review.challenge(id)
          },
          input(event,ctx) { pending.get(ctx.sessionKey).input(event,ctx) },
          qualify(batch) {
            const a = pending.get(batch[0].reply.sessionKey)
            requireIt(a && a.qualify === pending.get(batch[1].reply.sessionKey)?.qualify)
            return a.qualify(batch)
          }
        } : undefined
        provider = registerReviewHost(api,sdk,qualification,active)
      } catch {
        api.logger?.warn('Checkride: reviewer workspace provider unavailable. No reviewers started.')
      }
    }
  }
  const supported = typeof provider?.provision === 'function' && typeof provider.dispose === 'function'
  const templates = new Map()
  const host = api.runtime?.subagent
  // Collect tool declarations only. Register actual hooks once, then route
  // callbacks on the fresh session key before run() can acknowledge it.
  register({ config:api.config, pluginConfig:policy, runtime:api.runtime,
    registerTool:tool => templates.set(tool.name,tool) })
  const granted = api.config?.plugins?.entries?.['iron-bird-review-board']?.hooks?.allowConversationAccess === true
  const plan = templates.get('iron_bird_review_plan')
  const launch = templates.get('iron_bird_review_launch')
  const unavailable = missingReceipt ? 'native-request-receipt' : !supported ? 'reviewer-workspaces' : !granted ? 'hook-grant' :
    typeof api.on !== 'function' || !launch || !host?.getCurrentExecution || !api.runtime.agent?.session?.getSessionEntryAsync ||
    !api.runtime.sandbox?.resolveWorkspaceAuthority ? 'execution-binding' : null
  api.registerTool({...plan, async execute(...args) {
    const result = await plan.execute(...args)
    if (result.details.status === 'planned') {
      const missing = receiptReady() ? unavailable : 'native-request-receipt'
      result.details.connection = missing ? { status:'blocked', stage:missing } : { status:'available' }
      if (missing) result.content[0].text += ' Connected review unavailable: '+missing+'.'
    }
    return result
  }})
  function blocked(missing) {
    return { isError:true, details:{ status:'blocked', archived:false, connection:{status:'blocked',stage:missing} },
      content:[{type:'text',text:'Connected Checkride unavailable: '+missing+'. No reviewers started.'}] }
  }
  if (unavailable) {
    if (launch) api.registerTool({...launch, async execute() {
      return blocked(receiptReady() ? unavailable : 'native-request-receipt')
    }}, { optional:true })
    return
  }
  api.on('llm_input', (event, ctx) => pending.get(ctx.sessionKey)?.input(event,ctx))
  api.on('subagent_ended', event => {
    const target = pending.get(event.targetSessionKey)
    target?.ended(event)
    if (flight?.executor) {
      for (const seat of pending.values()) {
        if (seat !== target) seat.other(event.runId)
      }
    }
  })
  api.on('before_tool_call', (_, ctx) => pending.get(ctx.sessionKey)?.reject())
  if (flight?.dispatch) registerFlightDirection(api,flight,owner)
  const rideKey = id => hash(JSON.stringify([policy.projectId,policy.revision,policy.pin,id]))
  function start(ctx, args) {
    const auth = owner(ctx)
    requireIt(!retired && (!flight || args.id === flight.checkrideId))
    const issuedAt = Date.now()
    const end = performance.now() + 300000
    let challengeCommitment
    const key = rideKey(args.id)
    requireIt(policy.sharedReviewer === true && policy.required.length === 2 && !reviews.has(key))
    const expiresAt = Date.now()+300000
    const calls = new Map()
    const log = new Map()
    const leases = new Map()
    const model = api.config.agents.entries[worker]?.model
    let journal, board, coordinator, ended, timer, invalid = false, closed = false, checking = false, provisioned = false
    let stage = 'dispatch'
    let failed, cleanupFailed = false
    // Diagnostic codes are fixed labels, never exceptions, prompts or IDs.
    const fault = code => { failed ??= code; invalid = true }
    function cleanInputs() {
      for (const seat of log.values()) pending.delete(seat.sessionKey)
      leases.clear()
      log.clear()
    }
    function dispose() {
      if (closed) return
      closed = true
      if (flight && flight.finish === finish) flight.finish = undefined
      if (flight && reviews.get(key)?.dispose === dispose) flight.submit = undefined
      clearTimeout(timer)
      if (reviews.get(key)?.dispose === dispose) reviews.delete(key)
      cleanInputs()
      coordinator?.dispose()
      journal?.close()
      board = null
    }
    function current() {
      requireIt(!retired && !closed && Date.now() < expiresAt && !invalid && owner(ctx).workspace === auth.workspace)
    }
    // The host authenticates the verifier and dissenting reviewer separately.
    // Do not reuse the launch tool context after it returned, or give out
    // the board, a journal writer, or a way to direct implementation.
    function finish(challengeId, respond) {
      const valid = () => !closed && !retired && performance.now() < end && Date.now() < expiresAt &&
        reviews.get(key)?.board === board
      requireIt(valid() && flight.finish === finish && typeof respond === 'function' && challengeCommitment)
      const events = journal.replay(policy.projectId)
      const challenge = events[3]
      requireIt(events.length === 4 && challenge.type === 'challenge' && challenge.id === challengeId &&
        challenge.actor === auth.actor && challenge.payload.findingId === 'label' &&
        hash(JSON.stringify(events)) === challengeCommitment)
      flight.finish = undefined
      let awaiting = false
      try {
        board.beginVerification()
        const call = name => (...args) => { requireIt(valid()); return board[name](...args) }
        const result = respond(Object.freeze({
          evidence:call('evidence'), verify:call('verify'), dissent:call('dissent')
        }))
        if (result instanceof Promise) result.catch(()=>{})
        requireIt(result === undefined && valid())
        const report = board.report()
        const archive = journal.exportJSON(policy.projectId)
        requireIt(JSON.stringify(report.events) === archive)
        if (flight.dispatch) {
          armFlightDirection({flight,auth,valid,archive,read:()=>journal.exportJSON(policy.projectId),
            report,challengeId,pin:policy.pin,dispose})
          awaiting = true
        }
        return {report,archive,student:auth.actor,issuedAt}
      } finally { if (!awaiting) dispose() }
    }
    async function releaseWorkspaces() {
      if (!provisioned) return
      provisioned = false
      try { await bounded(provider.dispose(args.id),30000) }
      catch {
        cleanupFailed = true
        api.logger?.warn('Checkride reviewer cleanup unconfirmed; reconcile before another launch.')
        dispose()
        throw Error('Checkride cleanup unconfirmed; do not retry')
      }
    }
    const runtime = { subagent:{
      async run(request) {
        current()
        // The launcher has checked the bytes, roster and budget. Reserve
        // the ride before the first real dispatch, including across reload.
        if (!journal) {
          journal = newJournal(api,policy,args.id)
          if (flight) ownerSession = ctx.sessionKey
        }
        const packet = JSON.parse(request.message.split('\n')[1])
        const id = packet.reviewerId
        const sessionKey = request.sessionKey
        requireIt(!pending.has(sessionKey) && !log.has(id) && request.disableTools === true &&
          sessionKey.startsWith('agent:'+worker+':subagent:') && policy.required.includes(id))
        // A new UUID or the Codex hook's empty history alone is not evidence.
        const prior = await bounded(api.runtime.agent.session.getSessionEntryAsync({
          agentId:worker, sessionKey, readConsistency:'latest'
        }))
        requireIt(prior === undefined)
        current()
        const seat = { sessionKey, taskId:packet.taskId, ride:args.id, pin:packet.pin, pairs:[], started:Date.now(),
          fresh:prior === undefined }
        const task = { reviewerId:id, sessionId:seat.taskId, checkrideId:seat.ride,
          projectId:policy.projectId, revision:policy.revision, scope:policy.scope }
        provisioned = true
        const lease = await bounded(provider.provision({ task, pin:policy.pin }))
        current()
        requireIt(lease?.agentId === worker && text(lease.workspaceId) &&
          ![...log.values()].some(row => row.workspaceId === lease.workspaceId || row.lease === lease) &&
          typeof lease.subagent?.run === 'function' && typeof lease.subagent.waitForRun === 'function' &&
          ['stageFinding','readFinding','denialReceipt'].every(name => typeof lease[name] === 'function'))
        seat.lease = lease
        seat.workspaceId = lease.workspaceId
        seat.runtimeContext = []
        log.set(id, seat)
        pending.set(sessionKey, {
          qualify:insideAttempts,
          ended(event) {
            if (flight?.executor) {
              if (seat.ended || !text(event.runId) || event.targetKind !== 'subagent' ||
                event.outcome !== 'ok' || event.error || (seat.ackId && event.runId !== seat.ackId))
                fault('reviewer-completion')
              seat.ended = event.runId
            }
            ended(event)
          },
          other(run) {
            if (!text(run)) return
            if (seat.ackId) {
              if (seat.ackId === run) fault('reviewer-completion')
            } else {
              seat.conflicts ??= new Set()
              if (seat.conflicts.size >= 64) fault('reviewer-completion')
              else seat.conflicts.add(run)
            }
          },
          reject() { fault('reviewer-tool-call') },
          input(event, context) {
            try {
              if (context.agentId !== worker || context.sessionKey !== sessionKey) return fault('reviewer-context')
              // The embedded hook projects run.sandbox, not setup.sandbox.
              // An absent/false bit is never positive evidence. Require an
              // independent, exact run report from the admitted worker instead.
              if (context.sandboxed !== true) seat.needsReport = true
              if (!text(context.runId) || context.runId !== event.runId ||
                !text(context.sessionId) || context.sessionId !== event.sessionId) return fault('reviewer-identity')
              if (model?.primary !== event.provider+'/'+event.model) return fault('reviewer-route')
              if (!Array.isArray(event.tools) || event.tools.length) return fault('reviewer-tools')
              if (!Array.isArray(event.historyMessages) || event.historyMessages.length > 1 ||
                event.imagesCount !== 0) return fault('reviewer-history')
              // Embedded OpenClaw can project a current-turn runtime carrier
              // into history even on a brand new session. Its label alone
              // proves nothing: require independent host binding of its bytes.
              for (const message of event.historyMessages) {
                if (message?.role !== 'custom' || message.customType !== 'openclaw.runtime-context' ||
                  message.display !== false || message.details?.source !== 'openclaw-runtime-context' ||
                  message.details.runtimeContextCarrier !== true || !text(message.content))
                  return fault('reviewer-history')
                seat.runtimeContext.push(hash(JSON.stringify(message)))
              }
              if (typeof event.systemPrompt !== 'string' || !event.systemPrompt.includes(request.extraSystemPrompt))
                return fault('specialist-brief')
              if (event.prompt !== request.message) return fault('reviewer-prompt')
              requireIt(!checking && seat.pairs.length < 16 && Array.isArray(model.fallbacks) &&
                model.fallbacks.length === 0)
              if (seat.pairs.length === 0) {
                seat.runId = context.runId
                seat.sessionId = context.sessionId
                seat.toolFree = event.tools.length === 0
              }
              requireIt(context.sessionId === seat.sessionId && context.runId === seat.runId)
              const { runId, sessionId, prompt, systemPrompt, tools } = event
              const seen = { runId, sessionId, prompt, systemPrompt, tools:[...tools] }
              if ('sessionKey' in event) seen.sessionKey = event.sessionKey
              seat.pairs.push({event:seen,context:{runId:context.runId, sessionId:context.sessionId,sessionKey}})
            } catch { fault('reviewer-callback') }
          }
        })
        const ack = await lease.subagent.run(request)
        requireIt(ack?.sessionKey === sessionKey && text(ack.runId) && !leases.has(ack.runId))
        if (flight?.executor) {
          seat.ackId = ack.runId
          if (seat.conflicts?.has(ack.runId) || (seat.ended && seat.ended !== ack.runId))
            fault('reviewer-completion')
        }
        leases.set(ack.runId, lease)
        return ack
      },
      waitForRun:request => leases.get(request.runId).subagent.waitForRun(request)
    } }
    // The launcher owns all sessions; observations are from the Gateway, never
    // guessed from a hash, chat output or a reviewer-supplied principal.
    async function revalidate(released = false) {
      current()
      const rows = [...log.values()]
      requireIt(rows.length === 2)
      await Promise.all(rows.map(async seat => {
        const { sessionKey, sessionId, runId } = seat
        for (const digest of released ? [] : seat.runtimeContext) {
          const verified = await bounded(seat.lease.verifyRuntimeContext({ sessionKey,sessionId,runId,digest }))
          if (verified !== true) fault('reviewer-history')
          current()
        }
        const scope = api.runtime.sandbox.resolveWorkspaceAuthority({ config:api.config, agentId:worker, sessionKey })
        if (!scope.sandboxed || scope.workspaceAccess !== 'none') fault('workspace-authority')
        requireIt(scope.sandboxed === true && scope.workspaceAccess === 'none')
        // This path makes no local workspace available to the reviewers.
        // OpenShell is remote: local filesystem confinement cannot be asserted.
        // No other confinement diagnostic is acceptable.
        if (scope.confinementError) {
          requireIt(scope.confinementError === 'target sandbox backend does not provide local workspace confinement.' &&
            api.config.plugins.entries.openshell?.config?.mode === 'remote' &&
            (dedicated || api.config.agents.entries[worker].sandbox.backend === 'openshell'))
        }
        seat.readOnly = scope.workspaceAccess === 'none' && seat.toolFree
        const entry = await bounded(api.runtime.agent.session.getSessionEntryAsync({
          agentId:worker, sessionKey, readConsistency:'latest'
        }))
        if (entry?.sessionId !== sessionId) fault('session-replaced')
        if (entry?.pluginOwnerId !== 'iron-bird-review-board') fault('plugin-owner')
        requireIt(entry?.sessionId === sessionId && entry.archivedAt == null &&
          entry.pluginOwnerId === 'iron-bird-review-board')
        if (seat.needsReport) {
          const report = entry.systemPromptReport
          if (report?.source !== 'run' || report.sessionId !== sessionId || report.sessionKey !== sessionKey ||
            !Number.isSafeInteger(report.generatedAt) || report.generatedAt < seat.started ||
            report.generatedAt > Date.now()) fault('run-report')
          else if (report.sandbox?.sandboxed !== true || report.sandbox.mode !== 'all') fault('run-sandbox')
          else if (report.provider+'/'+report.model !== model.primary || !Array.isArray(report.tools?.entries) ||
            report.tools.entries.length !== 0) fault('run-tools')
          else if (!seat.pairs.every(pair => hash(pair.event.systemPrompt) === report.systemPrompt?.hash))
            fault('run-prompt')
          current()
        }
        const lifecycleRevision = entry.lifecycleRevision ?? null
        const execution = await bounded(host.getCurrentExecution({sessionKey,sessionId,lifecycleRevision,taskRunId:runId}))
        if (execution?.runId !== runId) fault('execution-owner')
        requireIt(execution?.runId === runId && Number.isSafeInteger(execution.generation) && execution.generation >= 0)
        if (seat.generation === undefined) {
          seat.generation = execution.generation
          seat.lifecycleRevision = lifecycleRevision
        }
        requireIt(seat.generation === execution.generation && seat.lifecycleRevision === lifecycleRevision)
      }))
      current()
    }
    // Both attempts must still be live for signed access. The board checks
    // both collected replies independently before consuming these receipts.
    async function insideAttempts(batch) {
      current()
      requireIt(flight?.executor && !checking && granted && log.size === 2 &&
        [...log.values()].every(s => s.pairs.length === 1 && !s.needsReport))
      checking = true
      await revalidate()
      return qualifyFindings(batch,log,revalidate,bounded)
    }
    const adapter = {
      runtime, config:api.config, pluginConfig:policy,
      registerTool:tool => calls.set(tool.name,tool),
      on(name, callback) { if (name === 'subagent_ended') ended = callback }
    }
    // Only writes by this board advance the private commitment. A copied
    // journal row, even with the right actor and finding, cannot open it.
    let revealed
    coordinator = coordinatorFactory(adapter, { workspace:auth.workspace, expiresAt, attempted,
      flightDispute:flight ? {projectId:policy.projectId,checkrideId:flight.checkrideId,pin:policy.pin} : undefined,
      journal:{ importJSON(json) {
        requireIt(!retired && !closed && journal)
        const count = journal.importJSON(json)
        if (flight) {
          const rows = JSON.parse(json)
          if (count === 3 && stage === 'journal') revealed = rows
          if (count === 1 && rows[0].type === 'challenge' && revealed) {
            challengeCommitment = hash(JSON.stringify([...revealed,rows[0]]))
            revealed = undefined
          }
        }
        return count
      } } })
    timer = setTimeout(dispose,300000).unref()
    return {
      async execute(callId, input) {
        let kept = false
        try {
          const result = await calls.get(launch.name).execute(callId,input)
          const d = result.details
          try {
            requireIt(d.status === 'dispatched' && d.replyCounts.collected === 2)
            stage = 'reviewer-input'
            checking = true
            if (!granted) fault('hook-grant')
            if (![...log.values()].every(s => s.pairs.length)) fault('missing-input')
            current()
            requireIt(granted && log.size === 2 && [...log.values()].every(s => s.pairs.length))
            const observations = Object.fromEntries([...log].map(([id,seat]) => [id,seat.pairs]))
            const { counts, receipts } = await coordinator.connect(result, observations, async batch => {
              stage = 'execution-binding'
              await revalidate()
              stage = 'finding-access'
              if (flight?.executor) return provider.consume(batch)
              return qualifyFindings(batch,log,revalidate,bounded)
            })
            current()
            if (!flight?.executor) {
              stage = 'seal'
              board = coordinator.seal(result,observations,receipts)
            }
            // Don't publish findings if a workspace couldn't be reconciled.
            stage = 'cleanup'
            await releaseWorkspaces()
            // Teardown may span a session reset. Check the live Gateway
            // bindings one last time, without invoking a retired lease.
            stage = 'execution-binding'
            await revalidate(true)
            current()
            if (flight?.executor) {
              stage = 'seal'
              board = coordinator.seal(result,observations,receipts)
            }
            stage = 'journal'
            const rows = board.reveal()
            let exercise
            if (flight) {
              const label = rows.shift()
              requireIt(rows.length === 2 && label.id === 'label' && label.actor === 'fixture' &&
                label.payload.injected === true && rows.every(r=>r.payload.injected === false))
              exercise = {id:label.id,text:label.payload.text,injected:true}
              flight.finish = finish
            }
            const findings = rows.map(row => ({ id:row.id, reviewer:row.actor, text:row.payload.text }))
            reviews.set(key,{auth, board, expiresAt, dispose, challenged:()=>!!challengeCommitment,
              challenge(id) {
                const rows = journal.replay(policy.projectId)
                const c = rows[3]
                requireIt(rows.length === 4 && c.type === 'challenge' && c.actor === auth.actor &&
                  c.id === id && c.payload.findingId === 'label' && hash(JSON.stringify(rows)) === challengeCommitment)
                return {checkrideId:flight.checkrideId, pin:policy.pin, findingId:c.payload.findingId,
                  commitment:challengeCommitment}
              }})
            kept = true
            api.logger?.info('Checkride revealed: 2 findings; reviewer leases 4 own reads, 2 denials')
            d.connection = { status:'revealed', boundary:'private-findings', ...(exercise ? {exercise} : {}),
              ...(flight?.executor ? {liveQualified:false,provider:flight.executor.transport === 'isolated' ? 'openai/gpt-6-luna' : 'ib467/fixture'} : {}),
              sandboxEvidence:flight?.executor ? 'diagnostic-executor' : [...log.values()].some(s => s.needsReport) ? 'bound-run-report' : 'input-hook', localFilesystem:'not-attested', ...counts, findings }
            d.isolationEvidence = 'host-receipts'
            d.archived = true
            result.content = [{type:'text',text:'Two findings sealed and revealed. Private finding access checked, not filesystem or Gateway history. No approval. Untrusted findings: '+JSON.stringify(findings)}]
            if (flight?.executor) result.content[0].text = 'Synthetic executor test, not live qualification. '+result.content[0].text
            if (exercise) result.content[0].text += ' Separate synthetic objection (not a reviewer finding): '+JSON.stringify(exercise)
          } catch {
            if (qualification && cleanupFailed)
              throw Error('Checkride cleanup unconfirmed; do not retry')
            stage = failed ?? stage
            api.logger?.warn('Checkride blocked: '+stage+'; inputs='+[...log.values()].map(s=>s.pairs.length).join(','))
            d.connection = { status:'blocked', stage }
            result.content = [{type:'text',text:d.replyCounts.collected+' of 2 replies collected. Checkride stopped at '+stage+'. No findings released. Reconcile before retrying.'}]
          }
          return result
        } finally {
          cleanInputs()
          if (!kept) dispose()
          await releaseWorkspaces()
        }
      }
    }
  }
  api.registerTool(ctx => ({...launch,
    description:'Start Checkride only on explicit direction. Launch two reviewers on the configured pin. Only reveal and journal both after verified private finding checks. Does not verify Gateway history or approve work. In code mode, look for openclaw__iron_bird_review_launch; use the exact listed name and schema.',
    async execute(callId,args) {
      if (!receiptReady()) return blocked('native-request-receipt')
      const input = structuredClone(args)
      return start(ctx,input).execute(callId,input)
    }
  }), { name:launch.name, optional:true })
  const challengeName = 'iron_bird_review_challenge'
  api.registerTool(ctx => {
    let tool
    register({ pluginConfig:policy, registerTool(t) { if (t.name === challengeName) tool = t },
      reviewHost:{
        authenticate:() => owner(ctx),
        resolveChallenge({actor,workspace,checkrideId}) {
          const entry = reviews.get(rideKey(checkrideId))
          if (!entry || entry.auth.actor !== actor || entry.auth.workspace !== workspace) return null
          if (flight && (retired || entry.challenged())) return null
          if (Date.now() >= entry.expiresAt) { entry.dispose(); return null }
          return entry.board
        }
      } })
    if (!flight) return tool
    return {...tool, async execute(callId,args) {
      const input = structuredClone(args)
      if (input?.findingId !== 'label') throw Error('Challenge unavailable')
      return tool.execute(callId,input)
    }}
  }, {name:challengeName})
}
