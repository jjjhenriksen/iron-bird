import test from 'node:test'
import assert from 'node:assert/strict'
import { registerDrawingConversation } from './drawing.mjs'

test('drawing comparison preserves B and names the missing check for C', () => {
  let command
  registerDrawingConversation({ registerCommand(entry) { command = entry } })
  assert.equal(command.name, 'drawing')
  assert.equal(command.requireAuth, true)
  const ask = args => command.handler({ args }).text
  const baseline = ask('B')
  assert.match(baseline, /Synthetic bench.*S1 bore diameter.*drawing B: accepted/)
  const changed = ask('C')
  assert.match(changed, /B → C: stale/)
  assert.match(changed, /Next: measure the S2 bore.*uncertainty interval.*0.02 mm/)
  assert.doesNotMatch(changed, /accepted/)
  assert.equal(ask('B'), baseline)
  assert.match(ask('D'), /choose/)
})
