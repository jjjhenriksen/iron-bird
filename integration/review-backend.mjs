import { createHash } from 'node:crypto'

// Capture the backend selected during the original reviewer turn. Never
// resolve a second sandbox from a session key or replace the stock backend.
export function registerReviewBackend(api, sdk, admit) {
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
    resolveWorkdir: params => sdk.getSandboxBackendWorkdirResolver('openshell')(params),
    manager: {
      describeRuntime: params => sdk.getSandboxBackendManager('openshell').describeRuntime(params),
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
      check(restricted(cfg) && denied(cfg.tools) && !params.registeredRuntimeIds?.length &&
        !params.runtimeId && !params.workspaceSource && sessionKey.startsWith('agent:'+agentId+':subagent:') &&
        scopeKey === sessionKey+':workspace:'+createHash('sha256').update(agentWorkspaceDir).digest('hex').slice(0,32))
      const attach = admit(sessionKey)
      check(typeof attach === 'function')
      const manager = sdk.getSandboxBackendManager('openshell')
      check(typeof manager?.describeRuntime === 'function' && typeof manager.removeRuntime === 'function')
      const handle = await sdk.requireSandboxBackendFactory('openshell')(params)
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
          sdk.getSandboxBackendManager('openshell') === manager)
      }
      // Only the host holding the lease can request removal, after its
      // private marker check. Never retry an uncertain delete by name.
      let removal
      const release = () => removal ??= ready().then(() => manager.removeRuntime(target))
        .then(() => absent(runtimeId))
      await absent(runtimeId)
      current()
      await attach(handle, release)
      current()
      await ready()
      current()
      check(!removal)
      return { ...handle, id }
    }
  })
  return () => { active = false; unregister() }
}
