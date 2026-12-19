import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import test from 'node:test'

function session(t) {
  const child = spawn(process.execPath, ['demo/challenge.mjs', '--measurement'], {
    cwd: new URL('../', import.meta.url), stdio: ['pipe', 'pipe', 'inherit'], timeout: 30000
  })
  t.after(() => { if (child.exitCode === null) child.kill() })
  const closed = once(child, 'close')
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const log = []
  return {
    async prompt(command) {
      while (true) {
        const { value, done } = await lines.next()
        assert.ok(!done, 'Expected prompt for ' + command)
        log.push(value)
        if (value.startsWith('Type "')) {
          assert.ok(value.startsWith('Type "' + command + '"'), value)
          return
        }
      }
    },
    send(command) { child.stdin.write(command + '\n') },
    async finish(command) {
      child.stdin.end(command + '\n')
      for await (const line of lines) log.push(line)
      assert.deepEqual(await closed, [0, null])
      return log
    }
  }
}

const original = 'Black Box replay: original upheld | active citations: 1 | events: 5'
const removed = 'Black Box replay: removed blocked | active citations: 0 | events: 6'
const restored = 'Black Box replay: restored upheld | active citations: 1 | events: 8'
const prefix = [original, original, removed]

function verify(stopped, completed) {
  const replay = log => log.filter(line => line.startsWith('Black Box replay:'))
  assert.deepEqual(replay(stopped), prefix)
  assert.deepEqual(replay(completed), [...prefix, original, removed, restored])
  assert.deepEqual(stopped.slice(0, -1), completed.slice(0, stopped.length - 1))
  assert.equal(stopped.at(-1), 'Stopped. Remaining checks: Not run.')
  assert.doesNotMatch(stopped.join('\n'), /restored|Requested: restore/i)
  assert.match(completed.at(-1), /^Restored the citation, not a new measurement/)
  for (const log of [stopped, completed]) {
    const stages = log.filter(line => /^(original|removed|restored) Proof:/.test(line))
    assert.equal(stages.length, log === stopped ? 2 : 3)
    assert.match(stages[0], /^original Proof: accepted 10.02–10.04 mm/)
    assert.match(stages[1], /^removed Proof: blocked no reading/)
    if (log === completed) assert.match(stages[2], /^restored Proof: accepted 10.02–10.04 mm/)
  }
}

test('concurrent synthetic measurement replays stop and restore independently', async t => {
  const a = session(t)
  const b = session(t)
  // Synchronize on actual output, not sleeps or process launch order.
  for (const command of ['reveal', 'challenge', 'remove', 'rerun']) {
    await Promise.all([a.prompt(command), b.prompt(command)])
    a.send(command)
    b.send(command)
  }
  await Promise.all([a.prompt('restore'), b.prompt('restore')])
  const stopped = await a.finish('stop')
  b.send('restore')
  await b.prompt('rerun')
  const completed = await b.finish('rerun')
  verify(stopped, completed)
  assert.throws(() => verify(completed, stopped), assert.AssertionError)
  const leaked = [...stopped.slice(0, -1), restored, stopped.at(-1)]
  assert.throws(() => verify(leaked, completed), assert.AssertionError)
})
