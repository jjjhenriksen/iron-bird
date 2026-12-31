// #467 qualification only. A host observation is a capability, not a field
// supplied by a model, plugin config, the launcher or a serialized SDK result.
// Stock isolated completions do not currently offer this observation.
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

const hash = x => createHash('sha256').update(x).digest('hex')
const required = ok => { if (!ok) throw Error('Isolated review evidence unavailable') }
const board = 'iron-bird-review-board'
// Exact tool-free Codex 0.180.0 read-only notice, distinct from the
// assigned brief. Do not infer a new policy from a returned digest.
const nativePermissions = '70795d16a20d94f7c0859fa5e86b7e434d116e75324b3bb8a3e5a41f7448f215'

export function isolatedReview(api, worker, {registering = false} = {}) {
  const observer = api.reviewCompletionObserver
  const route = 'openai/gpt-6-luna'
  const policy = () => {
    const config = api.config
    const role = config.agents.entries[worker]
    const llm = config.plugins.entries[board].llm
    required(isDeepStrictEqual(role.utilityModel, {primary:route,fallbacks:[]}) &&
      role.tools.toolSearch === false && role.tools.deny.includes('*') &&
      role.tools.sandbox.tools.deny.includes('*') &&
      config.agents.defaults.models[route].agentRuntime.id === 'codex' &&
      llm.allowModelOverride === false && llm.allowAuthProfileOverride === false &&
      llm.allowAgentIdOverride === false && isDeepStrictEqual(llm.allowedCompletionModels,[route]))
  }
  policy()
  const llm = api.runtime.llm
  required(typeof llm?.complete === 'function' && Object.isFrozen(observer) &&
    typeof observer?.available === 'function' && typeof observer.take === 'function' &&
    ((registering && observer.version === 1) || observer.available() === true))
  const complete = llm.complete.bind(llm)
  const used = new Set()
  return async function review({prompt,systemPrompt,sessionKey,sessionId,runId,facade,instanceDigest,signal,guard}) {
    policy()
    required(api.reviewCompletionObserver === observer && observer.available() === true &&
      [sessionKey,sessionId,runId].every(x => typeof x === 'string' && x && !used.has(x)) &&
      new Set([sessionKey,sessionId,runId]).size === 3 && facade && Object.isFrozen(facade) &&
      /^[0-9a-f]{64}$/.test(instanceDigest))
    used.add(sessionId)
    used.add(runId)
    used.add(sessionKey)
    await guard()
    signal.throwIfAborted()
    const request = Object.freeze({
      useUtilityModel:true,
      systemPrompt,
      messages:Object.freeze([Object.freeze({role:'user',content:prompt})]),
      purpose:'synthetic-checkride-467',
      execution:Object.freeze({mode:'isolated-agent-runtime',timeoutMs:45000,
        ...(observer.version === 1 ? {requireNativeReceipt:true} : {})}),
      signal
    })
    let result
    policy()
    required(api.reviewCompletionObserver === observer && observer.available() === true)
    try { result = await complete(request) }
    finally { await guard() }
    policy()
    const {text,provider,model,execution,audit} = result
    required(provider === 'openai' && model === 'gpt-6-luna' &&
      execution?.mode === 'isolated-agent-runtime' && execution.owner?.kind === 'harness' &&
      execution.owner.id === 'codex' && audit?.sessionKey === sessionKey && audit.caller?.id === board &&
      result.agentId === worker && Number.isSafeInteger(result.usage?.outputTokens) && result.usage.outputTokens > 0 &&
      (result.stopReason === undefined || result.stopReason === 'stop') &&
      (result.responseModel === undefined || result.responseModel === model) &&
      typeof text === 'string' && text.isWellFormed() && !!text.trim())
    // Only the result identity is a lookup key. Never give the observer the
    // expected hashes, session identifiers, workspace object or expected route.
    const row = await observer.take(result)
    await guard()
    policy()
    required(api.reviewCompletionObserver === observer && observer.available() === true &&
      row && row.result === result && row.facade === facade &&
      row.instanceDigest === instanceDigest && row.sessionKey === sessionKey &&
      row.sessionId === sessionId && row.runId === runId && row.replyHash === hash(text) &&
      row.provider === provider && row.model === model && row.harness === 'codex' &&
      row.auth === 'subscription' && row.status === 'completed' && row.fallback === false &&
      row.ephemeral === true && row.requests === 1 && row.completeCapture === true &&
      isDeepStrictEqual(row.input, {
        ...(Object.hasOwn(row.input,'permissionsHash') ? {permissionsHash:nativePermissions} : {}),
        systemHash:hash(systemPrompt), userHashes:[hash(prompt)],
        history:[], tools:[], images:[], extraContext:[]
      }))
    for (const id of [row.threadId,row.turnId,row.responseId,row.requestHash]) {
      required(typeof id === 'string' && !!id.trim() && !used.has(id))
      used.add(id)
    }
    required(/^[0-9a-f]{64}$/.test(row.requestHash) && result.text === text)
    return {text,requestHash:row.requestHash}
  }
}
