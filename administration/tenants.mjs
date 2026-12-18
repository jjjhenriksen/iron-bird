import { openBlackBox, memoryProvider } from '../packages/black-box/index.mjs'
import { rubricService } from './rubric.mjs'

// Host-only controls. Only the service and individual sessions go to clients.
export function tenantRegistry() {
  const names = new Set()
  const bindings = new WeakMap()
  function resolve(session) {
    const box = bindings.get(session)
    if (!box) throw Error('Forbidden')
    return box
  }
  const evidence = Object.freeze({
    search(session, project, term) {
      const box = resolve(session)
      if (typeof term !== 'string' || !term.trim()) throw TypeError('Expected search text')
      return box.replay(project).filter(row => row.payload.text?.includes(term))
    },
    inspect(session, project, id) {
      return resolve(session).replay(project).find(row => row.id === id) ?? null
    },
    exportJSON(session, project) {
      return resolve(session).exportJSON(project)
    }
  })
  return Object.freeze({
    evidence,
    provision(name, exerciseId) {
      if (typeof name !== 'string' || !/^[a-zA-Z0-9-]+$/.test(name))
        throw TypeError('Expected tenant slug')
      const key = name.toLowerCase()
      if (names.has(key)) throw Error('Reserved tenant name')
      const sessions = new Map()
      const service = rubricService(exerciseId, sessions)
      const box = openBlackBox({ provider: memoryProvider() })
      names.add(key)
      let retirement = null

      return Object.freeze({
        service,
        append(event) {
          if (retirement) throw Error('Inactive tenant')
          return box.append(event)
        },
        issue(role, id) {
          if (retirement) throw Error('Inactive tenant')
          if (!['instructor', 'learner'].includes(role) || typeof id !== 'string' || !id.trim())
            throw TypeError('Invalid membership')
          const session = Object.freeze({})
          sessions.set(session, { role, id })
          bindings.set(session, box)
          return session
        },
        retire() {
          if (retirement) throw Error('Inactive tenant')
          for (const session of sessions.keys()) bindings.delete(session)
          sessions.clear()
          retirement = Object.freeze({})
          return retirement
        },
        restore(receipt) {
          if (!retirement || retirement !== receipt) throw Error('Invalid retirement receipt')
          retirement = null
        }
      })
    }
  })
}
