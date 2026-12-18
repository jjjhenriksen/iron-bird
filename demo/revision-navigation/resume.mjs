import { restore } from './fork.mjs'

export const key = 'iron-bird:retry-bench:A1-fork:v1'
export const roleKey = 'iron-bird:retry-bench:demo-role'

// The synthetic tab starts as the learner. This is not host authorization.
export function draftState(storage) {
  try {
    if (storage.getItem(roleKey) !== null) return { status: 'restricted' }
    const saved = storage.getItem(key)
    return saved === null ? { status: 'empty' } : { status: 'ready', record: restore(saved) }
  } catch {
    return { status: 'unavailable' }
  }
}
