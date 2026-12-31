import { createHash } from 'node:crypto'

// Capture the backend selected during the original reviewer turn. Never
// resolve a second sandbox from a session key or replace the stock backend.
export function registerReviewBackend(api, sdk, admit, custody, reserved, witnessed = false) {
  const id = 'iron-bird-review'
  const agentId = 'iron-bird-reviewer'
  const check = ok => { if (!ok) throw Error('Reviewer sandbox unavailable') }
  const denied = policy => Array.isArray(policy?.deny) && policy.deny.includes('*')
  const restricted = cfg => cfg?.backend === id && cfg.mode === 'all' &&
    cfg.scope === 'session' && cfg.workspaceAccess === 'none' && !cfg.browser?.enabled
  const config = api.config
  const remote = config?.plugins?.entries?.openshell?.config
  const worker = config?.agents?.entries?.[agentId]
  const policy = () => check(remote?.mode === 'remote' && remote.autoProviders === false &&
    (remote.providers === undefined || (Array.isArray(remote.providers) && remote.providers.length === 0)) &&
    worker?.default !== true &&
    restricted(worker?.sandbox) && denied(worker.tools) && denied(worker.tools.sandbox?.tools))
  const issued = new Set()
  // The standalone qualification executor owns its ephemeral runtime.
  // Never overwrite the stock OpenShell factory or accept an adopted ID.
  const released = new Map()
  function clean(p) {
    if (!p.registeredRuntimeIds?.length) return true
    const old = released.get(p.sessionKey)
    return old && p.registeredRuntimeIds.length === 1 && old.id === p.registeredRuntimeIds[0] &&
      old.scope === p.scopeKey && reserved?.isResponse?.(p.sessionKey,old.id) === true
  }
  const reservations = new Map()
  if (reserved) check(custody && Object.isFrozen(reserved) &&
    typeof reserved.describeRuntime === 'function' && typeof reserved.reserve === 'function' &&
    typeof remote?.command === 'string' && !!remote.from?.trim())
  const managerForRun = () => reserved || sdk.getSandboxBackendManager('openshell')
  let active = true

  // OpenClaw 2026.12.21: describeRuntime(false,false) is also returned for
  // unreachable or untrusted targets. Require OpenShell's explicit miss.
  async function absent(name) {
    check(/^[a-z0-9][a-z0-9-]{0,62}$/.test(name))
    const argv = [remote.command?.trim() ?? 'openshell']
    for (const [field, flag] of [['gateway','--gateway'], ['gatewayEndpoint','--gateway-endpoint'],
      ['workspace','--workspace']]) {
      if (remote[field]) argv.push(flag, remote[field].trim())
    }
    argv.push('sandbox', 'get', name, '--output', 'json')
    const result = await sdk.runPluginCommandWithTimeout({ argv, timeoutMs:5000 })
    check(result.code === 1 && !result.stdout.trim() && /\bsandbox not found\b/i.test(result.stderr))
  }

  check(!sdk.getSandboxBackendFactory(id))
  const unregister = sdk.registerSandboxBackend(id, {
    ...(reserved ? {reserveRuntimeId(p) {
      policy()
      check(active && restricted(p.cfg) && !reservations.has(p.sessionKey) &&
        p.sessionKey.startsWith('agent:'+agentId+':subagent:') && clean(p) &&
        !p.workspaceSource && !p.cfg.docker?.binds?.length && !p.readOnlyResourceMounts?.length)
      const old = released.get(p.sessionKey)
      if (p.registeredRuntimeIds?.length && old && !old.retired) {
        reservations.set(p.sessionKey,{scopeKey:p.scopeKey,runtimeId:old.id,retiring:true})
        return old.id
      }
      const runtimeId = reserved.reserve(p)
      check(/^ib-[0-9a-f]{16}$/.test(runtimeId) && !issued.has(runtimeId))
      reservations.set(p.sessionKey,{scopeKey:p.scopeKey,runtimeId})
      return runtimeId
    }} : {}),
    resolveWorkdir: params => reserved ? '/sandbox' : sdk.getSandboxBackendWorkdirResolver('openshell')(params),
    manager: {
      describeRuntime: params => managerForRun().describeRuntime(params),
      // Housekeeping may forget a released runtime. A registry entry alone
      // never authorizes deleting a live sandbox, even after a restart.
      async removeRuntime({ entry }) {
        check(entry.backendId === id)
        await absent(entry.containerName)
      }
    },
    async factory(params) {
      const { sessionKey, scopeKey, agentWorkspaceDir, cfg } = params
      const current = () => {
        check(active)
        policy()
        params.assertRuntimeCurrent()
      }
      current()
      check(restricted(cfg) && denied(cfg.tools) && clean(params) &&
        (reserved ? params.runtimeId && reservations.get(sessionKey)?.runtimeId === params.runtimeId &&
          reservations.get(sessionKey)?.scopeKey === scopeKey && !cfg.docker?.binds?.length &&
          !params.readOnlyResourceMounts?.length : !params.runtimeId) && !params.workspaceSource && sessionKey.startsWith('agent:'+agentId+':subagent:') &&
        scopeKey === sessionKey+':workspace:'+createHash('sha256').update(agentWorkspaceDir).digest('hex').slice(0,32))
      if (params.registeredRuntimeIds?.length) {
        await absent(params.registeredRuntimeIds[0])
        current()
        check(clean(params))
        if (reservations.get(sessionKey)?.retiring) {
          const old = released.get(sessionKey)
          check(old && !old.retired && old.id === params.runtimeId && typeof sdk.SandboxRuntimeRetiredError === 'function')
          old.retired = true
          reservations.delete(sessionKey)
          throw new sdk.SandboxRuntimeRetiredError(old.id)
        }
      }
      const attach = admit(sessionKey)
      check(typeof attach === 'function')
      reservations.delete(sessionKey)
      const manager = managerForRun()
      check(typeof manager?.describeRuntime === 'function' && (reserved || typeof manager.removeRuntime === 'function'))
      const unavailable = async () => { throw Error('Reviewer I/O unavailable') }
      const handle = reserved ? Object.freeze({id:'openshell',mode:'remote',runtimeId:params.runtimeId,
        configLabel:remote.from.trim(),workdir:'/sandbox',runShellCommand:unavailable}) :
        await sdk.requireSandboxBackendFactory('openshell')(params)
      current()
      const { runtimeId, configLabel } = handle
      check(handle.id === 'openshell' && handle.mode === 'remote' && typeof handle.runShellCommand === 'function' &&
        typeof runtimeId === 'string' && !issued.has(runtimeId) && configLabel === (remote.from?.trim() ?? 'openclaw'))
      issued.add(runtimeId)
      const now = Date.now()
      const entry = { backendId:'openshell', sessionKey:scopeKey, containerName:runtimeId,
        image:configLabel, createdAtMs:now, lastUsedAtMs:now }
      const target = { entry, config, agentId }
      async function ready() {
        const state = await manager.describeRuntime(target)
        check(state.running === true && state.configLabelMatch === true && handle.runtimeId === runtimeId &&
          managerForRun() === manager)
      }
      // Only the host holding the lease can request removal, after its
      // private marker check. Never retry an uncertain delete by name.
      let removal
      const release = () => removal ??= ready().then(() => custody
        ? custody.remove(handle)
        : manager.removeRuntime(target))
        .then(() => absent(runtimeId))
        .then(() => { if (reserved && custody) released.set(sessionKey,{id:runtimeId,scope:scopeKey}) })
      await absent(runtimeId)
      current()
      // A shallow copy of the lazy backend includes a second command route
      // and a filesystem bridge closing over the original by-name handle.
      // Keep the original private. Only the owner may operate the store.
      let commitment
      const facade = custody ? Object.freeze({
        id, runtimeId, runtimeLabel:runtimeId, configLabel,
        get isolatedCompletionInstanceDigest() {
          if (!witnessed) return undefined
          current()
          check(!removal && /^[0-9a-f]{64}$/.test(commitment))
          return commitment
        },
        workdir:typeof handle.workdir === 'string' ? handle.workdir :
          sdk.getSandboxBackendWorkdirResolver?.('openshell')?.(params),
        runShellCommand:unavailable, buildExecSpec:unavailable,
        createFsBridge({sandbox}) {
          current()
          check(!removal && sandbox?.enabled === true && sandbox.backend === facade &&
            sandbox.backendId === id && sandbox.runtimeId === runtimeId &&
            sandbox.sessionKey === sessionKey && sandbox.workspaceAccess === 'none')
          return Object.freeze({
            resolvePath() { throw Error('Reviewer I/O unavailable') },
            readFile:unavailable, readDirectory:unavailable, writeFile:unavailable,
            mkdirp:unavailable, remove:unavailable, rename:unavailable, stat:unavailable
          })
        }
      }) : undefined
      commitment = await attach(handle, release, scopeKey, facade)
      if (witnessed) check(facade && facade.isolatedCompletionInstanceDigest === commitment)
      current()
      await ready()
      current()
      check(!removal)
      return facade ?? { ...handle, id }
    }
  })
  return () => { active = false; unregister() }
}
