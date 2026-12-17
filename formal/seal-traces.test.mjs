import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createCheckride } from '../packages/checkride/index.mjs'

const required = ['A','B']
const spec = { schemaVersion:1, id:'review', projectId:'fixture', revision:1,
  scope:'timing', reviewers:required.map(id => ({ id, kind:'agent' })) }

function* traces() {
  let level = ['']
  for (let depth = 0; depth <= 5; depth++) {
    yield* level
    level = level.flatMap(prefix => Array.from('ABXR', action => prefix + action))
  }
}

function compare(create) {
  let checked = 0
  for (const trace of traces()) {
    const board = create(spec, { required })
    const ids = new Map(board.sessions.map(task => [task.reviewerId, task.sessionId]))
    const missing = new Set(['A','B'])
    let disclosed = false
    for (const action of trace) {
      const reveal = action === 'R'
      const expected = !disclosed && (reveal ? !missing.has('A') && !missing.has('B') : missing.has(action))
      let actual = true
      let result
      try {
        if (reveal) result = board.reveal()
        else board.seal(ids.get(action) ?? 'unknown', [{ id:action, text:action }])
      } catch (error) {
        assert.match(error.message, /^(missing seals|unknown or already sealed session|expected sealed collection)$/)
        actual = false
      }
      if (actual !== expected) return { trace, action, expected, actual }
      if (!expected) continue
      if (reveal) {
        assert.deepEqual(result.map(row => row.id).sort(), ['A','B'])
        disclosed = true
      } else missing.delete(action)
    }
    checked++
  }
  return { checked }
}

test('two seats: all words of length zero through five match missing-set oracle', () => {
  assert.deepEqual(compare(createCheckride), { checked:1365 })
})

test('one fewer seal permits premature disclosure in the in-memory mutant', async () => {
  const file = new URL('../packages/checkride/index.mjs', import.meta.url)
  const source = readFileSync(file, 'utf8')
  const guard = 'seals.size === sessions.length'
  assert.equal(source.split(guard).length, 2)
  const mutant = source.replace(guard, 'seals.size >= sessions.length - 1')
    .replaceAll("'./policy.mjs'", JSON.stringify(new URL('./policy.mjs', file).href))
  const module = await import('data:text/javascript;base64,' + Buffer.from(mutant).toString('base64'))
  assert.deepEqual(compare(module.createCheckride), { trace:'AR', action:'R', expected:false, actual:true })
})
