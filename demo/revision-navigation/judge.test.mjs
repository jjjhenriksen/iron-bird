import test from 'node:test'
import assert from 'node:assert/strict'
import { walkthrough } from './judge.mjs'

test('replay preserves order without generating another comparison', () => {
  const run = walkthrough()
  const [first] = run('S1')
  const [second] = run('S2')
  assert.match(first, /allowed.*10 µm/)
  assert.match(second, /refused/)
  assert.deepEqual(run('replay'), [first, second])
  assert.deepEqual(run('replay'), [first, second])
})

test('reset drops every finding, including after replay', () => {
  const run = walkthrough()
  run('S1')
  run('replay')
  assert.deepEqual(run('reset'), [])
  assert.throws(() => run('replay'), /Nothing/)
  const refusal = run('S2')
  assert.deepEqual(run('replay'), refusal)
  assert.throws(() => walkthrough()('replay'), /Nothing/)
})
