import { reviewerCandidate } from './reviewer.mjs'

// Opt-in, nonempty numerical reports only. Internal consistency is not
// source verification: compare the cited rows against the pinned snapshot
// separately before relying on any observation. Never seal here.
export async function observationCandidate(handle) {
  const { taskId, text } = await reviewerCandidate(handle)
  try {
    const body = JSON.parse(text)
    // Only four keys and numeric leaves are permitted. Each field has one
    // colon, so also reject duplicate keys hidden by JSON.parse.
    if (!['count', 'matched', 'minY', 'maxY'].every(k => Object.hasOwn(body, k)) ||
        text.split(':').length !== 5) throw Error()
    const { count, matched, minY, maxY } = body
    if (!Array.isArray(matched) || !matched.length || matched.length !== count) throw Error()
    let last = 0
    let low = Infinity
    let high = -Infinity
    for (const pair of matched) {
      if (!Array.isArray(pair) || pair.length !== 2) throw Error()
      const [id, y] = pair
      if (!Number.isSafeInteger(id) || id <= last || !Number.isFinite(y)) throw Error()
      last = id
      low = Math.min(low, y)
      high = Math.max(high, y)
    }
    if (low !== minY || high !== maxY) throw Error()
    return { taskId, count, matched, minY, maxY }
  } catch {
    throw Error('Invalid observation candidate')
  }
}
