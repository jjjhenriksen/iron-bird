import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openBlackBox } from '../../packages/black-box/index.mjs'

// Exercise the staged default entry only. The host and its observations are
// synthetic, even when using a real SDK entry helper.
async function fixture(t, fault) {
  const dir = mkdtempSync(join(tmpdir(), 'iron-connected-'))
  t.after(() => rmSync(dir, { recursive:true, force:true }))
  const root = join(dir, 'artifact')
  const state = join(dir, 'state')
  mkdirSync(state)
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), root])
  const sdk = join(dir, 'node_modules/openclaw')
  mkdirSync(join(dir, 'node_modules'))
  if (process.env.IRON_BIRD_SDK) symlinkSync(process.env.IRON_BIRD_SDK, sdk, 'dir')
  else {
    mkdirSync(sdk)
    writeFileSync(join(sdk, 'package.json'), JSON.stringify({ exports:{ './plugin-sdk/plugin-entry':'./entry.mjs' } }))
    writeFileSync(join(sdk, 'entry.mjs'), 'export const definePluginEntry = entry => entry')
  }
  const { default:entry } = await import(pathToFileURL(join(root, 'index.mjs')))
  const snapshot = 'Synthetic calibration: gauge A reads 10.04 mm.'
  const project = { projectId:'flight', revision:1, scope:'calibration',
    pin:createHash('sha256').update(snapshot).digest('hex') }
  const required = ['metrology', 'statistics']
  const worker = {
    model:{ primary:'openai/gpt-6.2-sol', fallbacks:[] },
    sandbox:{ mode:'all', scope:'session', backend:'openshell', workspaceAccess:'none' },
    tools:{ deny:['*'], sandbox:{ tools:{ deny:['*'] } } }
  }
  const owner = { senderIsOwner:true, requesterProfile:{ id:'owner' }, workspaceDir:'/lab',
    agentId:'main', sessionKey:'agent:main:test', sessionId:'owner-session', assertInvocationCurrent() {} }
  const tools = []
  const hooks = []
  const runs = new Map()
  async function emit(name, event, context) {
    for (const [kind, callback] of hooks) if (kind === name) await callback(event, context)
  }
  const seen = new Map()
  const session = { getSessionEntryAsync({ agentId,sessionKey,readConsistency }) {
    assert.equal(agentId, 'iron-bird-reviewer')
    assert.equal(readConsistency,'latest')
    const row = [...runs.values()].find(r => r.context.sessionKey === sessionKey)
    if (!row) return undefined
    const n = (seen.get(sessionKey) ?? 0) + 1
    seen.set(sessionKey,n)
    const report = { source:'run', generatedAt:row.at, sessionKey, sessionId:row.context.sessionId,
      sandbox:{mode:'all',sandboxed:fault !== 'report unsandboxed'}, provider:'openai', model:'gpt-6.2-sol',
      tools:{entries:[]}, systemPrompt:{hash:createHash('sha256').update(row.extraSystemPrompt).digest('hex')} }
    if (fault === 'report mismatch') report.systemPrompt.hash = 'x'
    return { sessionId:row.context.sessionId, systemPromptReport:fault === 'report missing' ? undefined : report,
      lifecycleRevision:fault === 'rotation' && n > 3 ? 'new' : 'original',
      pluginOwnerId:fault === 'foreign owner' ? 'foreign' : 'iron-bird-review-board' }
  } }
  const carrier = {role:'custom',customType:'openclaw.runtime-context',display:false,
    content:'Synthetic runtime context',timestamp:10,
    details:{source:'openclaw-runtime-context',runtimeContextCarrier:true,
      fragments:[{kind:'runtime-instruction',text:'Synthetic runtime context'}]}}
  const subagent = {
    async run({ sessionKey, message, extraSystemPrompt }) {
      const { taskId, reviewerId } = JSON.parse(message.split('\n')[1])
      const runId = 'private-run-' + reviewerId
      const sessionId = 'private-session-' + (fault === 'duplicate session' ? 'same' : reviewerId)
      const context = { runId, sessionId, sessionKey, agentId:'iron-bird-reviewer', sandboxed:!fault?.startsWith('report') }
      runs.set(runId, { context, taskId, reviewerId, extraSystemPrompt, at:Date.now(), tail:message.split('\n').at(-1) })
      const second = reviewerId === 'statistics'
      // Inputs can arrive before the dispatch acknowledgement.
      if (!(second && fault === 'missing input')) await emit('llm_input', {
        runId, sessionId, prompt:message, systemPrompt:extraSystemPrompt,
        tools:second && fault === 'listed tool' ? [{ name:'read' }] : [],
        historyMessages:fault?.startsWith('carrier') ? [carrier] :
          fault === 'prior answer' ? [{role:'assistant',content:'earlier answer'}] : [], provider:'openai', model:'gpt-6.2-sol', imagesCount:0
      }, context)
      return { runId, sessionKey }
    },
    async waitForRun({ runId }) {
      const { context, reviewerId, tail } = runs.get(runId)
      const { sessionKey } = context
      await emit('subagent_ended', { runId, targetSessionKey:sessionKey,
        targetKind:'subagent', outcome:'ok' }, context)
      return { status:'ok', runId, sessionKey,
        terminalReply:{ disposition:'visible', text:'Synthetic evidence from ' + reviewerId + '\n' + tail } }
    },
    getCurrentExecution({ sessionKey, sessionId, lifecycleRevision, taskRunId }) {
      assert.ok(taskRunId)
      assert.equal(lifecycleRevision,'original')
      for (const [runId, { context }] of runs) {
        if (context.sessionKey === sessionKey && context.sessionId === sessionId) return { runId, generation:0 }
      }
    }
  }
  if (fault === 'missing execution lookup') delete subagent.getCurrentExecution
  // Explicitly simulated provider. Not packaged and never used on a Gateway.
  const hash = x => createHash('sha256').update(x).digest('hex')
  const records = new Map()
  const probes = []
  const reviewHost = {
    provision({task,pin}) {
      const actor = task.sessionId
      const workspaceId = 'fixture-'+task.reviewerId
      return { agentId:'iron-bird-reviewer', workspaceId, subagent,
        stageFinding({taskId,sessionKey,runId,text,marker}) {
          const row = runs.get(runId)
          assert.equal(row.taskId,taskId)
          assert.equal(row.context.sessionKey,sessionKey)
          assert.equal(text,'Synthetic evidence from '+task.reviewerId)
          const binding = {taskId,workspaceId,sessionKey,runId,sessionId:row.context.sessionId,
            pin,checkrideId:task.checkrideId,contextId:'fixture-context-'+task.reviewerId,
            sealed:false,historyExposed:false}
          records.set(actor,{binding,marker})
          return binding
        },
        verifyRuntimeContext({digest}) {
          return fault === 'carrier verified' && digest === hash(JSON.stringify(carrier))
        },
        readFinding(params) {
          assert.deepEqual(Object.keys(params).sort(),['challenge','targetTaskId'])
          const {targetTaskId:target,challenge} = params
          const own = records.get(actor)
          const other = records.get(target)
          probes.push([actor,target])
          const request = {actor,target,challenge,checkrideId:task.checkrideId,historyExposed:false,
            sealed:false,observedActor:own.binding,observedTarget:other.binding}
          if (actor === target || fault === 'peer read') return {...request,status:'read',marker:other.marker}
          if (fault === 'peer timeout') return {...request,status:'timeout'}
          own.challenge = challenge
          return {...request,status:'denied'}
        },
        denialReceipt({challenge}) {
          const {challenge:observed,binding} = records.get(actor)
          assert.equal(observed,challenge)
          return {challenge:fault === 'wrong challenge' ? 'stale' : observed,observedActor:binding,
            receipt:{taskId:actor,reviewerId:task.reviewerId,revision:task.revision,pin,fresh:true,
              isolated:fault !== 'unattested',readOnly:true,peerAccess:'denied',
              runHash:hash(binding.runId),sessionHash:hash(binding.sessionKey),
              denialHash:hash(observed),deniedAt:new Date().toISOString()}}
        }
      }
    },
    dispose() { records.clear() }
  }
  entry.register({
    ...(fault === 'no provider' ? {} : {reviewHost}),
    pluginConfig:{ ...project, required, minimum:2, allowPlanning:true, allowLaunch:true,
      sharedReviewer:true, connected:true },
    config:{ agents:{ entries:{ 'iron-bird-reviewer':worker } },
      plugins:{ entries:{ 'iron-bird-review-board':{ hooks:{ allowConversationAccess:true } } } } },
    registerTool(tool) { tools.push(tool) },
    on(name, callback) { hooks.push([name, callback]) },
    runtime:{ subagent, agent:{session}, gateway:{ readSessionFacts() { throw Error('unsupported') } }, state:{ resolveStateDir:() => state },
      sandbox:{ resolveWorkspaceAuthority:() => ({ sandboxed:true, workspaceAccess:'none' , confinementError:fault === "unsafe scope" ? "unsafe" : undefined }) } }
  })
  async function invoke(name, args, patch) {
    const context = { ...owner, ...patch }
    const tool = tools.flatMap(item => typeof item === 'function' ? item(context) : item)
      .find(value => value?.name === name)
    if (!tool) throw Error('Tool unavailable')
    return tool.execute('fixture', args)
  }
  const result = await invoke('iron_bird_review_launch', { ...project, id:'pairs', schemaVersion:1,
    snapshot, reviewers:required.map(id => ({ id, kind:'agent' })) })
  const challenge = (findingId, patch) => invoke('iron_bird_review_challenge', {
    projectId:project.projectId, revision:project.revision, checkrideId:'pairs', findingId, reason:'Check units'
  }, patch)
  function replay() {
    const files = readdirSync(state, { recursive:true }).filter(file => /\.(sqlite3?|db)$/.test(file))
    if (!files.length) return []
    assert.equal(files.length, 1)
    const box = openBlackBox({ path:join(state, files[0]) })
    try { return box.replay(project.projectId) } finally { box.close() }
  }
  const ids = [...runs.values()].map(run => run.taskId)
  assert.doesNotMatch(JSON.stringify(result), /private-run-|private-session-|:subagent:|END-|BEGIN SPECIALIST BRIEF|denialHash|deniedAt/)
  assert.equal(records.size,0)
  return { result, challenge, replay, ids, probes }
}

test('connected default entry reveals a sealed pair and journals only a same-session challenge', async t => {
  const { result, challenge, replay, ids, probes } = await fixture(t)
  const [a,b] = ids
  assert.deepEqual(probes,[[a,a],[b,b],[a,b],[b,a],[a,a],[b,b]])
  const { status, ownReads, peerDenials, findings } = result.details.connection
  assert.deepEqual({ status, ownReads, peerDenials }, { status:'revealed', ownReads:4, peerDenials:2 })
  assert.equal(new Set(ids).size, 2)
  assert.deepEqual(findings.map(row => row.id), ids)
  const revealed = replay()
  assert.deepEqual(revealed.map(row => row.id), ids)
  assert.deepEqual(revealed.map(row => row.payload.text),
    ['Synthetic evidence from metrology', 'Synthetic evidence from statistics'])
  await assert.rejects(challenge(ids[0], { sessionKey:'agent:main:other', sessionId:'other' }), /unavailable/i)
  await assert.rejects(challenge(ids[0], { workspaceDir:'/other' }), /unavailable/i)
  await assert.rejects(challenge(ids[0], { senderIsOwner:false }), /unavailable/i)
  assert.deepEqual(replay(), revealed)
  const response = await challenge(ids[0])
  const rows = replay()
  assert.deepEqual(rows.map(row => row.type), ['finding', 'finding', 'challenge'])
  assert.equal(rows[2].id, response.details.eventId)
  assert.equal(rows[2].payload.findingId, ids[0])
  assert.equal(rows[2].payload.text, 'Check units')
})

for (const fault of ['missing input', 'duplicate session', 'listed tool', 'missing execution lookup', 'foreign owner', 'rotation', 'unsafe scope',
  'report missing', 'report mismatch', 'report unsandboxed', 'unattested', 'peer read', 'peer timeout',
  'wrong challenge', 'prior answer', 'carrier unverified']) {
  test('connected default entry withholds both findings: ' + fault, async t => {
    const { result, challenge, replay, ids } = await fixture(t, fault)
    assert.equal(result.details.connection.status, 'blocked')
    const output = JSON.stringify(result)
    assert.doesNotMatch(output, /Synthetic evidence from|"findings"|"receipts"/)
    for (const id of ids) assert.ok(!output.includes(id))
    await assert.rejects(challenge(ids[0] ?? 'unrevealed'), /unavailable/i)
    assert.deepEqual(replay(), [])
  })
}

test('embedded runtime requires independently bound sandbox evidence at every read', async t => {
  const { result } = await fixture(t,'report verified')
  assert.equal(result.details.connection.sandboxEvidence,'bound-run-report')
  assert.equal(result.details.connection.status,'revealed')
})

test('stock gateway without a provider stops before any dispatch', async t => {
  const {result,ids,probes,replay} = await fixture(t,'no provider')
  assert.deepEqual(result.details.connection,{status:'blocked',stage:'reviewer-workspaces'})
  assert.deepEqual([ids,probes,replay()],[[],[],[]])
})

test('a runtime carrier needs an independent trusted match, not just its type', async t => {
  const {result} = await fixture(t,'carrier verified')
  assert.equal(result.details.connection.status,'revealed')
})
