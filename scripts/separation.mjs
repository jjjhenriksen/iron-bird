import { checkPeerControls } from '../integration/peer-controls.mjs'

const id = x => typeof x === 'string' && x.trim() === x && x.length > 0

export async function qualifySeparation(pin, seats, read, timeoutMs = 5000) {
  const { projectId, revision, checkrideId } = pin
  const bindings = structuredClone(seats)
  if (!id(projectId) || !id(checkrideId) ||
      !(id(revision) || (Number.isSafeInteger(revision) && revision > 0)) ||
      !Array.isArray(bindings) || bindings.length !== 2 ||
      !bindings.every(s => id(s.sessionKey)) || bindings[0].sessionKey === bindings[1].sessionKey ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000)
    throw Error('Invalid separation setup')
  const sessions = new Map(bindings.map(s => [s.taskId, s.sessionKey]))
  return checkPeerControls(bindings, async request => {
    const controller = new AbortController()
    const started = performance.now()
    let timer
    try {
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => { reject(Error()); controller.abort() }, timeoutMs)
      })
      const observed = await Promise.race([deadline, read({ ...request }, controller.signal)])
      const { projectId: project, revision: rev, checkrideId: ride, sealed,
        actorSession, targetSession, ...reply } = observed
      if (performance.now() - started >= timeoutMs || project !== projectId ||
          rev !== revision || ride !== checkrideId || sealed !== false ||
          actorSession !== sessions.get(request.actor) ||
          targetSession !== sessions.get(request.target)) throw Error()
      return reply
    } finally {
      clearTimeout(timer)
    }
  })
}
