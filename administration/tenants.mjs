import { rubricService } from './rubric.mjs'

// Host-only controls. Only the service and individual sessions go to clients.
export function tenantRegistry() {
  const names = new Set()
  return Object.freeze({
    provision(name, exerciseId) {
      if (typeof name !== 'string' || !/^[a-zA-Z0-9-]+$/.test(name))
        throw TypeError('Expected tenant slug')
      const key = name.toLowerCase()
      if (names.has(key)) throw Error('Reserved tenant name')
      const sessions = new Map()
      const service = rubricService(exerciseId, sessions)
      names.add(key)
      let retirement = null

      return Object.freeze({
        service,
        issue(role, id) {
          if (retirement) throw Error('Inactive tenant')
          if (!['instructor', 'learner'].includes(role) || typeof id !== 'string' || !id.trim())
            throw TypeError('Invalid membership')
          const session = Object.freeze({})
          sessions.set(session, { role, id })
          return session
        },
        retire() {
          if (retirement) throw Error('Inactive tenant')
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
