import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const sealed = 'Synthetic Checkride | simulated reviewers | sealed reports: 2'
const reveal = 'Type "reveal" to show the sealed review, or "stop".'
const challenge = 'Type "challenge" to test the dependence on that reading, or "stop".'
const finding = 'CR-002 r1 finding: The repeat reading supports accepting the S1 bore under drawing B.'
const dissent = 'CR-002 r1 dissent: The first interval crosses the limit. A quote alone cannot replace the repeat reading.'
const drained = 'QA: input chunk delivered'

function checkSealed(lines) {
  assert.ok(!lines.some(line => /finding:|dissent:/i.test(line)), 'Premature finding or dissent')
  assert.deepEqual(lines, [sealed, reveal])
}

test('the sealed measurement CLI reveals only after a complete input line', { timeout: 5000 }, async t => {
  // Observe delivery in the child, after readline's synchronous data handling
  // and its queued continuations. A stdout fence keeps observation ordered.
  const observer = 'process.stdin.on("data", () => setImmediate(() => console.log(' +
    JSON.stringify(drained) + ')))'
  const child = spawn(process.execPath, [
    '--import', 'data:text/javascript,' + encodeURIComponent(observer),
    fileURLToPath(new URL('./challenge.mjs', import.meta.url)), '--measurement'
  ], { stdio: ['pipe', 'pipe', 'pipe'], signal: t.signal })
  t.after(() => { if (child.exitCode === null) child.kill() })
  child.stdin.on('error', () => {}) // A premature exit is reported by the missing barrier.
  let stderr = ''
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk })
  const closed = new Promise(resolve => {
    child.once('error', resolve)
    child.once('close', (code, signal) => resolve({ code, signal }))
  })
  const output = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const seen = []
  async function through(barrier) {
    while (true) {
      const { value, done } = await output.next()
      assert.ok(!done, 'CLI exited before ' + barrier + ': ' + stderr)
      if (value !== drained) seen.push(value)
      if (value === barrier) return
    }
  }

  await through(reveal)
  checkSealed(seen)
  for (const part of ['re', 'veal']) {
    child.stdin.write(part)
    await through(drained)
    checkSealed(seen)
  }
  assert.throws(() => checkSealed([...seen, dissent]), /Premature finding or dissent/)

  child.stdin.write('\n')
  await through(challenge)
  assert.deepEqual(seen, [
    sealed, reveal, finding, dissent,
    'Does acceptance survive without the repeat measurement?', challenge
  ])
  child.stdin.end('stop\n')
  await through('Stopped. Remaining checks: Not run.')
  assert.deepEqual(await closed, { code: 0, signal: null })
  assert.equal(stderr, '')
})
