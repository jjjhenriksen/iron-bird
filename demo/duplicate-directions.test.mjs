import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const script = ['reveal', 'challenge', 'remove', 'rerun', 'restore', 'rerun']

function play(commands) {
  return execFileSync(process.execPath, ['challenge.mjs', '--measurement'], {
    cwd: import.meta.dirname, input: commands.join('\n') + '\n', encoding: 'utf8', timeout: 10000
  }).trimEnd().split('\n')
}

test('duplicating any single measurement command leaves the directed history unchanged', () => {
  const baseline = play(script)
  const positions = baseline.flatMap((line, i) => line.startsWith('Type "') ? [i] : [])
  const prompts = positions.map(i => baseline[i])
  assert.deepEqual(prompts.map(line => line.split('"')[1]), script)
  assert.deepEqual(baseline.filter(line => line.includes('Proof:')).map(line =>
    line.split(' ').slice(0, 3).join(' ')), [
    'original Proof: accepted', 'Requested: remove |', 'removed Proof: blocked',
    'Requested: restore |', 'restored Proof: accepted'
  ])
  const original = 'Black Box replay: original upheld | active citations: 1 | events: 5'
  const removed = 'Black Box replay: removed blocked | active citations: 0 | events: 6'
  const restored = 'Black Box replay: restored upheld | active citations: 1 | events: 8'
  assert.deepEqual(baseline.filter(line => line.startsWith('Black Box replay:')),
    [original, original, removed, original, removed, restored])

  function check(lines, index) {
    const expected = baseline.slice()
    // After completion there is no next prompt and trailing input has no effect.
    if (index + 1 < script.length) {
      const next = prompts[index + 1]
      const position = positions[index + 1]
      expected.splice(position + 1, 0, 'No change. Choose the current step or stop.', next)
    }
    assert.deepEqual(lines, expected, 'duplicate at step ' + (index + 1))
  }

  for (const [index, command] of script.entries()) {
    check(play(script.toSpliced(index + 1, 0, command)), index)
  }

  const extra = baseline.find(line => line.startsWith('restored Proof:'))
  assert.throws(() => check(baseline.toSpliced(-1, 0, extra), script.length - 1),
    assert.AssertionError)
})
