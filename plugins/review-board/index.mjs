import { registerConnected } from './connected.mjs'
import { isDeepStrictEqual } from 'node:util'
import { createHash, randomUUID } from 'node:crypto'
import { reviewerLauncher, reviewerCandidate, checkSpecialistInputs } from './integration/reviewer.mjs'
import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { createCheckride, sealPair, validateReceipt } from './checkride/index.mjs'
import { requireThat as check, nonblank } from './checkride/policy.mjs'
import manifest from './openclaw.plugin.json' with { type: 'json' }

const config = manifest.configSchema
const { projectId, revision, scope, pin } = config.properties
function record(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
}
const agent = record({ id: projectId, kind: { type: 'string', const: 'agent' } })
const parameters = record({
  schemaVersion: { type: 'integer', const: 1 }, id: projectId, projectId, revision, scope, pin,
  reviewers: { type: 'array', items: agent, minItems: 2 }
})

// Direct harness calls must not rely on host schema validation.
function exact(value, schema) {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === schema.required.length &&
    schema.required.every(key => Object.hasOwn(value, key)), 'unexpected or missing fields')
}

function plan(policy, input) {
  const { allowLaunch, sharedReviewer, connected, ...planning } = policy
  check(connected === undefined || typeof connected === 'boolean', 'invalid connection mode')
  check(sharedReviewer === undefined || typeof sharedReviewer === 'boolean', 'invalid reviewer mode')
  check(allowLaunch === undefined || typeof allowLaunch === 'boolean', 'invalid launch policy')
  exact(planning, config)
  check(policy.allowPlanning === true && Number.isSafeInteger(policy.minimum), 'planning denied')
  check(Array.isArray(policy.required) && new Set(policy.required).size === policy.required.length,
    'invalid specialist policy')
  for (const id of policy.required) nonblank(id)
  if (sharedReviewer) {
    check(digest(catalog) === catalogPin, 'invalid specialist catalog')
    const briefs = JSON.parse(catalog)
    const assigned = policy.required.map(id => Object.hasOwn(briefs, id) && briefs[id])
    check(assigned.every(Boolean) && new Set(assigned).size === assigned.length,
      'shared reviewers require distinct known specialist briefs')
  }
  exact(input, parameters)
  for (const key of ['projectId', 'revision', 'scope', 'pin']) {
    check(input[key] === policy[key], 'outside authorized snapshot')
  }
  check(Array.isArray(input.reviewers), 'expected roster')
  for (const reviewer of input.reviewers) {
    exact(reviewer, agent)
    check(nonblank(reviewer.id).trim() === reviewer.id, 'untrimmed reviewer')
  }
  const board = createCheckride(input, policy)
  const assignments = board.sessions.map(({ reviewerId }) => ({ reviewerId }))
  check(assignments.length === input.reviewers.length &&
    assignments.every(({ reviewerId }, i) => reviewerId === input.reviewers[i].id), 'assignment mismatch')
  const { schemaVersion, id, projectId, revision, scope, pin } = input
  return { schemaVersion, id, projectId, revision, scope, pin, assignments,
    status: 'planned', isolationEvidence: 'unattested', archived: false }
}

const launchFields = record({ ...parameters.properties,
  snapshot: { type: 'string', minLength: 1, maxLength: 16384 } })
const agentIdPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/
const digest = value => createHash('sha256').update(value).digest('hex')

// Routing is host policy, never a tool argument. Config checks are not isolation evidence.
function workerId(config,connected) {
  const id = 'iron-bird-reviewer'
  const worker = config?.agents?.entries?.[id]
  const sandbox = worker?.sandbox
  const denied = rules => Array.isArray(rules?.deny) && rules.deny.includes('*')
  check(worker?.default !== true && sandbox?.mode === 'all' && sandbox.scope === 'session' &&
    (sandbox.backend === 'openshell' || (connected === true && sandbox.backend === 'iron-bird-review')) &&
    sandbox.workspaceAccess === 'none' &&
    denied(worker.tools) && denied(worker.tools.sandbox?.tools), 'restricted reviewer worker required')
  return id
}

function registerLaunch(api, retain, journal, original, attempted = new Set(), flightDispute) {
  const host = api.runtime?.subagent
  if (api.pluginConfig?.allowLaunch !== true || typeof host?.run !== 'function') return
  // Only observe active seats. Never infer a missing session from a launch alone.
  const active = new Map()
  const pending = new Map()
  api.on?.('subagent_ended', event => {
    // Until acknowledgment, a different session may still name our run.
    // Remember only bounded conflict IDs, never event bodies or findings.
    for (const waiting of pending.values()) {
      if (!waiting.conflicts || waiting.sessionKey === event.targetSessionKey ||
          typeof event.runId !== 'string' || waiting.conflicts.has(event.runId)) continue
      if (waiting.conflicts.size >= 64) waiting.confirmed = false
      else waiting.conflicts.add(event.runId)
    }
    const byRun = active.get(event.runId)
    const bySession = pending.get(event.targetSessionKey)
    if (byRun && bySession && byRun !== bySession) {
      bySession.confirmed = false
      bySession.wake?.()
    }
    const seat = byRun ?? bySession
    if (!seat) return
    seat.confirmed = seat.confirmed === undefined && event.targetKind === 'subagent' &&
      event.targetSessionKey === seat.sessionKey && event.outcome === 'ok' && !event.error &&
      typeof event.runId === 'string' && (!seat.runId || event.runId === seat.runId)
    seat.observed = event.runId
    seat.wake?.()
  })

  async function completion(seat, missingSession) {
    // Event delivery and agent.wait are independent. Bound the extra latency.
    if (missingSession && seat.confirmed === undefined && typeof api.on === 'function') {
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 1000)
        seat.wake = () => { clearTimeout(timer); resolve() }
      })
      seat.wake = undefined
    }
    return seat.confirmed
  }
  api.registerTool({
    name: 'iron_bird_review_launch', label: 'Launch Checkride reviewers',
    description: 'Start Checkride only on explicit direction, using the configured reviewers and pinned snapshot. Collects bound reply candidates when supported; never seals findings. In code mode, look for openclaw__iron_bird_review_launch; use the exact listed name and schema.',
    parameters: launchFields,
    async execute(_callId, args) {
      const policy = structuredClone(api.pluginConfig)
      const request = structuredClone(args)
      exact(request, launchFields)
      const { snapshot, ...input } = request
      const planned = plan(policy, input)
      const roster = planned.assignments.map(item => item.reviewerId)
      check(policy.allowLaunch === true && roster.length <= 8 &&
        roster.length === policy.required.length &&
        roster.every(id => agentIdPattern.test(id) && policy.required.includes(id)),
        'outside configured launch roster')
      check(typeof snapshot === 'string' && snapshot.trim() && snapshot.isWellFormed() &&
        Buffer.byteLength(snapshot) <= 16384 && digest(snapshot) === policy.pin, 'snapshot bytes do not match pin')
      const key = digest(JSON.stringify([planned.projectId, planned.revision, planned.pin, planned.id]))
      check(attempted.size < 64 && !attempted.has(key), 'launch already attempted or budget exhausted')
      // Validate the complete built catalog before spending a launch attempt.
      check(digest(catalog) === catalogPin, 'invalid specialist catalog')
      const briefs = JSON.parse(catalog)
      const hosts = roster.map(id => {
        if (!Object.hasOwn(briefs, id)) return host
        const extraSystemPrompt = 'BEGIN SPECIALIST BRIEF\n' + briefs[id] + '\nEND SPECIALIST BRIEF'
        return { run: request => host.run({ ...request, extraSystemPrompt }),
          waitForRun: request => host.waitForRun(request) }
      })
      const worker = policy.sharedReviewer ? workerId(api.config,policy.connected) : undefined
      // Only a trusted host may opt into a single-observation snapshot.
      // The snapshot digest was checked above; reviewer prose never selects IDs.
      if (original !== undefined) {
        let pinned
        try { pinned = JSON.parse(snapshot) } catch { throw TypeError('invalid original snapshot') }
        check(original?.projectId === input.projectId && original.revision === input.revision &&
          original.checkrideId === input.id &&
          ['projectId','revision','checkrideId','observationId','proofResultId'].every(
            key => pinned?.[key] === original[key]), 'original snapshot mismatch')
        // Compact packets may omit records, but embedded evidence must agree.
        const scoped = (record, id) => record?.schemaVersion === 1 &&
          record.projectId === original.projectId && record.revision === original.revision &&
          record.id === id
        if (Object.hasOwn(pinned, 'observation'))
          check(scoped(pinned.observation, original.observationId), 'original observation mismatch')
        if (Object.hasOwn(pinned, 'proof')) {
          const { proof } = pinned
          check(scoped(proof, original.proofResultId) &&
            (!Object.hasOwn(proof, 'observationId') || proof.observationId === original.observationId),
            'original Proof mismatch')
          if (Object.hasOwn(proof, 'observation'))
            check(scoped(proof.observation, original.observationId) &&
              (!Object.hasOwn(pinned, 'observation') ||
                isDeepStrictEqual(proof.observation, pinned.observation)), 'original evidence mismatch')
        }
      }
      // CR-001 is a host-selected exercise, never a launch argument. Keep the
      // seeded objection out of both specialist requests and the public plan.
      let spec = input
      if (flightDispute !== undefined) {
        check(retain && original === undefined && input.revision === 1 &&
          isDeepStrictEqual(flightDispute, { projectId:input.projectId, checkrideId:input.id,
            pin:planned.pin }), 'wrong flight exercise')
        spec = { ...input, injected:[{ id:'label', text:'Remove +1 day' }] }
      }
      const board = retain ? createCheckride(spec, policy, journal, original) : undefined
      const dispatchedAt = Date.now()
      const tasks = new Map(board?.sessions.map(s => [s.reviewerId, s.sessionId]))
      attempted.add(key)
      const seats = []
      const handles = new Map()
      const runs = new Set()
      const sessions = new Set()
      const tracking = new Map()
      const assigned = new Map()
      for (const [seat, reviewerId] of roster.entries()) {
        try {
          const source = hosts[seat]
          const tracker = { conflicts:new Set() }
          const launch = reviewerLauncher({
            async run(request) {
              tracker.sessionKey = request.sessionKey
              check(!pending.has(request.sessionKey), 'duplicate session')
              pending.set(request.sessionKey, tracker)
              return source.run(request)
            },
            waitForRun: request => source.waitForRun(request)
          }, worker ?? reviewerId, planned.pin)
          tracking.set(reviewerId, tracker)
          const handle = await launch({ taskId: tasks.get(reviewerId) ?? randomUUID(), reviewerId, revision: planned.revision,
            snapshot, pin: planned.pin, scope: planned.scope })
          check(!runs.has(handle.runId.trim()) && !sessions.has(handle.sessionKey), 'duplicate run or session')
          check(!active.has(handle.runId), 'duplicate active run')
          tracker.runId = handle.runId
          if (tracker.conflicts.has(handle.runId) ||
              (tracker.confirmed && tracker.observed !== handle.runId)) tracker.confirmed = false
          tracker.conflicts = undefined
          active.set(handle.runId, tracker)
          assigned.set(reviewerId, handle)
          sessions.add(handle.sessionKey)
          runs.add(handle.runId.trim())
          if (retain && Object.hasOwn(briefs, reviewerId)) handles.set(reviewerId, handle)
          seats.push({ reviewerId, runHash: digest(handle.runId), sessionHash: digest(handle.sessionKey) })
        } catch {
          // An unacknowledged dispatch can still be running; stop, do not retry.
          break
        }
      }
      const status = seats.length === roster.length ? 'dispatched' : 'dispatch-unconfirmed'
      const replies = new Map()
      if (status === 'dispatched' && typeof host.waitForRun === 'function') {
        await Promise.all([...assigned].map(async ([id, handle]) => {
          try {
            const seat = tracking.get(id)
            const candidate = await reviewerCandidate(handle, { requireIdentity: true, extended: true,
              completion: missing => completion(seat, missing) })
            if (seat.confirmed === false) return
            replies.set(id, Object.freeze({ projectId: planned.projectId, revision: planned.revision,
              pin: planned.pin, reviewerId: id, sessionKey: handle.sessionKey, runId: handle.runId, ...candidate }))
          } catch {
            // A missing or unsuitable terminal observation is not a finding.
          }
        }))
      }
      for (const [id, seat] of tracking) {
        if (active.get(seat.runId) === seat) active.delete(seat.runId)
        if (pending.get(seat.sessionKey) === seat) pending.delete(seat.sessionKey)
        if (seat.confirmed === false) replies.delete(id)
      }
      const replyCounts = { collected: replies.size, unconfirmed: roster.length - replies.size }
      const text = seats.length + ' of ' + roster.length + ' reviewer launches acknowledged. ' +
        (status === 'dispatched' ? '' : 'Dispatch unconfirmed; do not retry automatically. ') +
        replyCounts.collected + ' of ' + roster.length + ' replies collected; isolation not verified; nothing sealed or archived.'
      const result = { content: [{ type:'text', text }], details: { ...planned, status, seats, replyCounts } }
      if (retain && handles.size === roster.length) retain(result, handles, replies, board, dispatchedAt, policy.pin)
      return result
    }
  }, { optional: true })
}

const challengeFields = record({ projectId, checkrideId:projectId, revision,
  findingId:projectId, reason:projectId })
const active = new WeakMap()

// In-process coordinator API only. Never enroll a supplied plan, packet or board.
export function createActiveBoard(spec, policy, workspace, expiresAt, journal = null) {
  const { projectId, revision, scope, pin } = policy
  nonblank(workspace)
  nonblank(pin)
  check(Number.isSafeInteger(expiresAt) && expiresAt > Date.now(), 'invalid expiry')
  check(spec.projectId === projectId && spec.revision === revision && spec.scope === scope,
    'outside authorized snapshot')
  const board = createCheckride(spec, policy, journal)
  active.set(board, { workspace, projectId, revision, pin, checkrideId:spec.id, expiresAt })
  return { board, revoke: () => active.delete(board) }
}

function challenge(api, args) {
  exact(args, challengeFields)
  const { projectId, checkrideId, revision, findingId, reason } = args
  for (const value of [projectId, checkrideId, findingId, reason]) nonblank(value)
  const { reviewHost, pluginConfig } = api
  const { actor, workspace } = reviewHost.authenticate()
  nonblank(actor)
  nonblank(workspace)
  const { pin } = pluginConfig
  check(projectId === pluginConfig.projectId && revision === pluginConfig.revision, 'wrong project')
  const binding = { workspace, projectId, checkrideId, revision, pin }
  const board = reviewHost.resolveChallenge({ actor, ...binding })
  const known = active.get(board)
  check(known && Date.now() < known.expiresAt &&
    Object.keys(binding).every(key => known[key] === binding[key]), 'inactive board')
  return board.challenge(findingId, actor, reason)
}

// Project only the fields needed for this check. Never use sessionId as a
// launch key, or let a callback override the context through object spread.
function pairedInputs(pairs, sessions) {
  const own = (record, key) => Object.getOwnPropertyDescriptor(record, key)?.value
  const present = value => typeof value === 'string' && value.trim().length > 0
  if (!Array.isArray(pairs)) throw Error()
  const inputs = []
  let session
  for (let i = 0; i < pairs.length; i++) {
    const pair = own(pairs, i)
    const event = own(pair, 'event')
    const context = own(pair, 'context')
    const runId = own(event, 'runId')
    const sessionId = own(event, 'sessionId')
    const sessionKey = own(context, 'sessionKey')
    if (![runId, sessionId, sessionKey].every(present) ||
        own(context, 'runId') !== runId || own(context, 'sessionId') !== sessionId ||
        sessionId === sessionKey || (session !== undefined && session !== sessionId) ||
        ('sessionKey' in event && own(event, 'sessionKey') !== sessionKey)) throw Error()
    session = sessionId
    inputs.push({ runId, sessionKey, prompt:own(event, 'prompt'),
      systemPrompt:own(event, 'systemPrompt'), tools:own(event, 'tools') })
  }
  if (session === undefined || sessions.has(session)) throw Error()
  sessions.add(session)
  return inputs
}

// Trusted in-process registration instead of ordinary entry.register.
// Only the original execute result selects a batch; never read its public fields.
export function registerSpecialistCoordinator(api, lifecycle = null) {
  const bound = new Set()
  const workspace = lifecycle?.workspace
  const expiresAt = lifecycle?.expiresAt
  const journal = lifecycle?.journal
  const original = structuredClone(lifecycle?.original)
  if (lifecycle !== null) {
    nonblank(workspace)
    check(Number.isSafeInteger(expiresAt) && expiresAt > Date.now() &&
      typeof journal?.importJSON === 'function', 'invalid lifecycle')
  }
  let batches = new WeakMap()
  const expires = performance.now() + 300_000
  const valid = () => batches && performance.now() < expires
  const dispose = () => { for (const board of bound) active.delete(board); bound.clear(); batches = null }
  const timer = setTimeout(dispose, 300_000).unref()
  register(api, (result, handles, replies, board, dispatchedAt, pin) => {
    if (valid()) batches.set(result, { handles, replies, board, dispatchedAt, pin, binding:structuredClone(result.details) })
  }, journal, original, lifecycle?.attempted, structuredClone(lifecycle?.flightDispute))
  function verify(result, observations, project) {
    try {
      if (!valid()) throw Error()
      const { handles } = batches.get(result)
      if (!observations || typeof observations !== 'object' || Array.isArray(observations) ||
          Reflect.ownKeys(observations).length !== handles.size) throw Error()
      let inputEvents = 0
      for (const [id, handle] of handles) {
        const events = Object.getOwnPropertyDescriptor(observations, id)?.value
        inputEvents += checkSpecialistInputs(handle, project(events), catalog).inputEvents
      }
      if (!valid()) throw Error()
      return { seats: handles.size, inputEvents, listedTools: 0 }
    } catch {
      throw Error('Specialist input evidence unconfirmed')
    }
  }
  return Object.freeze({
    dispose() {
      clearTimeout(timer)
      dispose()
    },
    // Only the original in-process launch may populate its private stores.
    // No public result fields, reviewer text or supplied handles select seats.
    async connect(result, observations, qualify) {
      const sessions = new Set()
      verify(result, observations, pairs => pairedInputs(pairs, sessions))
      const { board, replies } = batches.get(result)
      check(replies.size === 2 && board.sessions.length === 2, 'incomplete pair')
      return qualify(board.sessions.map(task => ({ task, reply:replies.get(task.reviewerId) })))
    },
    verify(result, observations) {
      return verify(result, observations, events => events)
    },
    // Trusted host only: not a tool. Never take report text from a receipt.
    seal(result, observations, receipts) {
      const sessions = new Set()
      verify(result, observations, pairs => pairedInputs(pairs, sessions))
      const { replies, board, dispatchedAt, pin, binding } = batches.get(result)
      check(board.sessions.length === 2 && replies.size === 2 &&
        Array.isArray(receipts) && receipts.length === 2, 'incomplete pair')
      const evidence = structuredClone(receipts)
      const pending = board.sessions.map(({ reviewerId, sessionId }, i) => {
        const reply = replies.get(reviewerId)
        const receipt = evidence[i]
        check(reply?.taskId === sessionId && receipt?.runHash === digest(reply.runId) &&
          receipt.sessionHash === digest(reply.sessionKey), 'wrong launch binding')
        return { sessionId, receipt, rows:[{ id:sessionId, text:reply.text }] }
      })
      // Refuse bad evidence before consuming either seat. Native seal still rechecks.
      const checked = new Map()
      const now = Date.now()
      for (const task of board.sessions) {
        const entry = pending[checked.size]
        const receipt = validateReceipt(entry.receipt, task, pin, dispatchedAt, now, checked)
        checked.set(task.sessionId, { receipt })
      }
      check(valid() && batches.has(result), 'expired coordinator')
      if (lifecycle !== null) check(Date.now() < expiresAt, 'expired lifecycle')
      batches.delete(result)
      sealPair(board, pending)
      if (lifecycle !== null) {
        const {projectId, revision, id:checkrideId} = binding
        active.set(board, {workspace, projectId, revision, checkrideId, pin, expiresAt})
        bound.add(board)
      }
      return board
    },
    verifyPairs(result, observations) {
      const sessions = new Set()
      return verify(result, observations, pairs => pairedInputs(pairs, sessions))
    }
  })
}

// Only the in-process qualification driver gets a continuation. Neither
// plugin settings nor launch arguments can seed an objection or select a
// different board. Keep the ordinary plugin and its three tools unchanged.
const flightRegistrations = new WeakMap()
const flightPin = '41ef098faf172b04b12c2f42da267fac30bc945a550c4168d1e0498f36094507'
export function prepareFlightReview(api, checkrideId, executor) {
  check(qualificationBuild && !flightRegistrations.has(api), 'Flight exercise unavailable')
  nonblank(checkrideId)
  // Only the test registration, never configuration or a tool call, can
  // install a transport. It cannot change the normal serving profile.
  if (executor !== undefined) check(executor?.owner && executor.harness === 'ib467' &&
    api.config?.agents?.entries?.['iron-bird-reviewer']?.model?.primary === 'ib467/fixture',
    'Unverified flight transport')
  const flight = {checkrideId,executor:executor && Object.freeze({...executor})}
  flightRegistrations.set(api,flight)
  return (challengeId, respond) => {
    check(typeof flight.finish === 'function', 'Flight exercise unavailable')
    return flight.finish(challengeId,respond)
  }
}

// This synthetic-only registration must be opted into by the private
// qualification driver, before tool registration. No config flag enables it.
export function prepareFlightDirection(api, dispatch) {
  const flight = flightRegistrations.get(api)
  check(qualificationBuild && flight && !flight.dispatch && typeof dispatch === 'function',
    'Direction unavailable')
  flight.dispatch = dispatch
}

export default definePluginEntry({
  id: manifest.id, name: manifest.name, description: 'Plan or launch a Checkride, or challenge an active review.',
  register(api) {
    const flight = flightRegistrations.get(api)
    // The dedicated qualification artifact cannot downgrade to plain dispatch.
    if (qualificationBuild) {
      check(flight !== null, 'Already registered')
      const policy = api.pluginConfig
      if (flight || policy?.pin === flightPin) {
        flightRegistrations.set(api,null)
        check(flight && policy?.pin === flightPin && policy.projectId === 'synthetic-flight' &&
          policy.revision === 1 && policy.scope === 'CR-001' && policy.minimum === 2 &&
          isDeepStrictEqual(policy.required,['systems','safety']), 'Wrong flight qualification')
      }
      check(api.pluginConfig?.connected === true &&
        api.config?.agents?.entries?.['iron-bird-reviewer']?.sandbox?.backend === 'iron-bird-review',
        'Qualification requires connected reviewer workspaces')
    }
    if (api.pluginConfig?.connected === true) {
      return registerConnected(api, registerSpecialistCoordinator, register, qualificationBuild, flight)
    }
    register(api)
  }
})

function register(api, retain, journal, original, attempted, flightDispute) {
    api.registerTool({
      name: 'iron_bird_review_plan', label: 'Plan Checkride',
      description: 'Plan Checkride assignments only. Never starts reviewers. In code mode, look for openclaw__iron_bird_review_plan; use the exact listed name and schema.',
      parameters,
      async execute(_callId, args) {
        let details
        try {
          details = plan(structuredClone(api.pluginConfig), structuredClone(args))
        } catch (error) {
          if (!(error instanceof TypeError) || error.message !== 'outside authorized snapshot') throw error
          return { isError: true, details: { status: 'blocked', archived: false },
            content: [{ type: 'text', text: 'Plan blocked. No reviewers started. Check the project, revision, scope and pin against the original practice packet. Ask the operator for a matching packet; do not widen access.' }] }
        }
        const text = 'Planned ' + details.assignments.length + ' assignments. No sessions started; not archived.'
        return { content: [{ type: 'text', text }], details }
      }
    })
    registerLaunch(api, retain, journal, original, attempted, flightDispute)
    if (typeof api.reviewHost?.authenticate !== 'function' ||
        typeof api.reviewHost.resolveChallenge !== 'function') return
    api.registerTool({
      name: 'iron_bird_review_challenge', label: 'Challenge finding',
      description: 'Dispute a revealed finding without deciding it.',
      parameters: challengeFields,
      async execute(_callId, args) {
        try {
          const eventId = challenge(api, structuredClone(args))
          return { content: [{ type:'text', text:'Challenge recorded: ' + eventId }], details:{ eventId } }
        } catch {
          // No oracle for findings, board state or host authorization failures.
          throw new Error('Challenge unavailable')
        }
      }
    })
}

// Host-only projection. Never accept receipts from a reviewer tool call.
export function jobCard(job, receipts) {
  const { projectId, revision, requestId, provenance, permissions } = job
  const operations = ['calculation', 'protected-file', 'network', 'model-provider']
  const valid = condition => check(condition, 'Invalid job card evidence')
  valid([projectId, requestId].every(x => typeof x === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(x)))
  valid(Number.isSafeInteger(revision) && revision > 0 && ['synthetic', 'live', 'replay'].includes(provenance))
  valid(Array.isArray(permissions) && permissions.length > 0 && Array.isArray(receipts))
  const rows = new Map()
  for (const { operation, policy } of permissions) {
    valid(operations.includes(operation) && !rows.has(operation) && ['allow', 'deny'].includes(policy))
    rows.set(operation, { policy, observed: 'not observed' })
  }
  for (const receipt of receipts) {
    valid(['projectId', 'revision', 'requestId', 'provenance'].every(key => receipt[key] === job[key]))
    const { operation, kind, outcome, boundary } = receipt
    const row = rows.get(operation)
    valid(row && boundary === (operation === 'model-provider' ? 'provider' : 'sandbox'))
    if (kind === 'prediction') continue
    valid(kind === 'enforcement' && row.observed === 'not observed' &&
      ['permitted', 'refused'].includes(outcome))
    row.observed = outcome
  }
  return [
    provenance + ' · ' + projectId + ' r' + revision + ' · request ' + requestId,
    ...Array.from(rows, ([operation, row]) =>
      (operation === 'model-provider' ? 'Outside sandbox' : 'Sandbox') +
      ' · ' + operation + ': policy ' + row.policy + '; ' + row.observed),
    'Operator: verify missing receipts and discrepancies before relying on this job.'
  ].join('\n')
}

const validTraceId = value => typeof value === 'string' && value.length > 0 && value.trim() === value
const steps = [
  ['findingId', 'finding'], ['challengeId', 'challenge'], ['dissentId', 'dissent'],
  ['responseId', 'evidence'], ['directionId', 'decision'], ['correctionId', 'evidence'],
  ['rerunId', 'evidence']
]

// Host-only preview over a complete reopened Checkride, not an approval.
// Only the initial findings followed by one dispute are supported here.
export function pendingDirection(events, pins) {
  const blocked = { status:'blocked', authenticated:false, authorized:false }
  if (!Array.isArray(events) || events.length < 4 || !pins) return blocked
  const { projectId, revision, checkrideId, findingId, challengeId, dissentId,
    responseId, originalObservationId, originalResultId } = pins
  const ids = [findingId, challengeId, dissentId, responseId]
  if (![projectId, checkrideId, ...ids, originalObservationId, originalResultId].every(validTraceId) ||
      !(validTraceId(revision) || (Number.isSafeInteger(revision) && revision > 0))) return blocked
  const rows = new Map()
  const boundary = events.length - 3
  for (const [i, row] of events.entries()) {
    if (row?.schemaVersion !== 1 || row.projectId !== projectId || row.revision !== revision ||
        row.source !== 'checkride:' + checkrideId || !validTraceId(row.id) || rows.has(row.id) ||
        row.type !== steps[Math.max(0, i - boundary + 1)][1] ||
        !validTraceId(row.payload?.text)) return blocked
    rows.set(row.id, row)
  }
  const selected = ids.map(id => rows.get(id))
  const links = { findingId, challengeId, dissentId, responseId,
    observationId:originalObservationId, proofResultId:originalResultId }
  for (const [i, row] of selected.entries()) {
    if (row?.type !== steps[i][1]) return blocked
    const p = row.payload
    if (Object.entries(links).some(([key, value]) => Object.hasOwn(p, key) && p[key] !== value) ||
        ['directionId','correctionId','rerunId'].some(key => Object.hasOwn(p, key)) ||
        (i > 0 && p.findingId !== findingId) || (i >= 2 && p.challengeId !== challengeId) ||
        (i === 0 && p.observationId !== originalObservationId) ||
        ((i === 0 || i === 3) && p.proofResultId !== originalResultId)) return blocked
  }
  const record = selected[3].payload.record
  if (record?.id !== originalResultId || record.projectId !== projectId ||
      record.revision !== revision || record.schemaVersion !== 1) return blocked
  // A compact Proof reference may omit observation details. If supplied,
  // they must identify the same observation as the pinned finding.
  if (Object.hasOwn(record, 'observationId') && record.observationId !== originalObservationId)
    return blocked
  if (Object.hasOwn(record, 'observation')) {
    const observation = record.observation
    if (observation?.id !== originalObservationId || observation.schemaVersion !== 1 ||
        observation.projectId !== projectId || observation.revision !== revision) return blocked
  }
  return { status:'awaiting-direction', authenticated:false, authorized:false,
    events:selected.map(({ id, type, payload }) => ({ id, type, text:payload.text })) }
}

// The caller supplies append-ordered, reopened events and separately trusted pins.
// This checks links, not the source, actors, measurements or reviewer independence.
export function checkCorrectionTrace(events, pins) {
  const blocked = { status: 'blocked', authenticated: false }
  if (!pins || !Array.isArray(events)) return blocked
  const { projectId, revision, originalObservationId, originalResultId,
    correctedObservationId, rerunResultId } = pins
  const ids = steps.map(([key]) => pins[key])
  if (![projectId, ...ids, originalObservationId, originalResultId,
    correctedObservationId, rerunResultId].every(validTraceId) ||
    new Set(ids).size !== ids.length || originalObservationId === correctedObservationId ||
    originalResultId === rerunResultId ||
    !(validTraceId(revision) || (Number.isSafeInteger(revision) && revision > 0))) return blocked

  const rows = new Map()
  for (const [index, row] of events.entries()) {
    if (row?.projectId !== projectId || !validTraceId(row.id) || rows.has(row.id)) return blocked
    rows.set(row.id, { row, index })
  }
  const eventLinks = Object.fromEntries(steps.map(([key]) => [key, pins[key]]))
  let previous = -1
  const selected = []
  for (const [key, type] of steps) {
    const match = rows.get(pins[key])
    if (!match || match.index <= previous) return blocked
    const { row, index } = match
    if (row.schemaVersion !== 1 || row.type !== type || row.revision !== revision ||
      !row.payload || !validTraceId(row.payload.text)) return blocked
    // Optional links may repeat context but must not contradict the pinned trace.
    const corrected = key === 'correctionId' || key === 'rerunId'
    const knownLinks = { ...eventLinks, previousObservationId: originalObservationId,
      observationId: corrected ? correctedObservationId : originalObservationId,
      proofResultId: corrected ? rerunResultId : originalResultId }
    if (Object.entries(knownLinks).some(([link, expected]) =>
      Object.hasOwn(row.payload, link) && row.payload[link] !== expected)) return blocked
    selected.push(row)
    previous = index
  }

  const [finding, objection, dissent, response, direction, correction, rerun] =
    selected.map(row => row.payload)
  const { findingId, challengeId, responseId, directionId, correctionId } = pins
  if (![objection, dissent, response, direction, correction, rerun]
    .every(payload => payload.findingId === findingId) ||
    ![dissent, response, direction].every(payload => payload.challengeId === challengeId) ||
    direction.responseId !== responseId || correction.directionId !== directionId ||
    rerun.correctionId !== correctionId ||
    finding.observationId !== originalObservationId ||
    finding.proofResultId !== originalResultId || response.proofResultId !== originalResultId ||
    correction.previousObservationId !== originalObservationId ||
    correction.observationId !== correctedObservationId ||
    rerun.observationId !== correctedObservationId || rerun.proofResultId !== rerunResultId) return blocked

  return { status: 'linked', authenticated: false, events: structuredClone(selected) }
}
