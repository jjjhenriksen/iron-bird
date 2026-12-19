import { createHash } from 'node:crypto'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync, spawn } from 'node:child_process'

function play(input, ...args) {
  return execFileSync(process.execPath, ['challenge.mjs', ...args], {
    cwd: import.meta.dirname, input, encoding: 'utf8', timeout: 10000
  })
}

test('challenge preserves dissent and separates the two findings before a directed rerun', async () => {
  const log = await direct(cmd => cmd + '\nrerun\n')
  assert.match(log, /Injected finding: Remove \+1 day.*overturned Keep \+1 day.*dissent .*UTC.*upheld .*405\/225/s)
  assert.match(log, /Direction: fix duration.*r1 evidence: stale.*r2: Not run.*r2 Proof: passed/s)
  assert.match(log, /A 225 minutes .*offset: 1\nB 225 minutes .*offset: 0/)
})

test('early commands cannot substitute for challenge or direction', () => {
  for (const input of ['fix duration\nrerun\nstop\n', 'challenge\nrerun\nstop\nfix duration\nrerun\n']) {
    const log = play(input)
    assert.match(log, /No change.*Stopped/s)
    assert.doesNotMatch(log, /Direction:|r2 Proof:|passed/)
  }
})

test('direction alone leaves revision two untested at EOF', async () => {
  const log = await direct(cmd => cmd + '\n')
  assert.match(log, /r1 evidence: stale.*Stopped. r2 rerun: Not run/s)
  assert.doesNotMatch(log, /r2 Proof:|passed/)
})

const measure = input => play(input, '--measurement')

test('sealed counts only; neither early challenge nor early removal advances the review', () => {
  const sealed = measure('challenge\nremove\nstop\nreveal\n')
  assert.match(sealed, /sealed reports: 2.*No change.*Stopped/s)
  assert.doesNotMatch(sealed, /S1|bore|reading|finding|dissent|Proof|accepted/i)
  const revealed = measure('reveal\nremove\nrerun\nstop\n')
  assert.match(revealed, /finding: The repeat reading.*dissent: The first interval.*No change/s)
  assert.doesNotMatch(revealed, /Proof:|Black Box replay/)
})

test('restoration recovers support but not the original history', () => {
  const log = measure('reveal\nchallenge\nremove\nrerun\nrestore\nrerun\n')
  assert.match(log, /original Proof: accepted 10.02–10.04 mm.*removed Proof: blocked no reading.*restored Proof: accepted 10.02–10.04 mm/s)
  assert.equal(log.match(/Control S1\/B: 10.01–10.07 mm \| inconclusive \| acceptance unsupported/g)?.length, 3)
  assert.deepEqual(log.split('\n').filter(line => line.startsWith('Black Box replay:')).slice(-3), [
    'Black Box replay: original upheld | active citations: 1 | events: 5',
    'Black Box replay: removed blocked | active citations: 0 | events: 6',
    'Black Box replay: restored upheld | active citations: 1 | events: 8'
  ])
})

test('stop and EOF cannot turn a requested change into a completed rerun', () => {
  const start = 'reveal\nchallenge\nremove\n'
  const stopped = measure(start + 'stop\nrerun\n')
  assert.match(stopped, /Requested: remove .*Not run.*Stopped/s)
  assert.doesNotMatch(stopped, /removed Proof:/)
  const pending = measure(start + 'rerun\nrestore\n')
  assert.match(pending, /removed Proof: blocked.*Requested: restore .*Not run.*Stopped/s)
  assert.doesNotMatch(pending, /restored Proof:|replay: restored/)
})

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
async function direct(answer, ...args) {
  const child = spawn(process.execPath, ['challenge.mjs', ...args], {
    cwd: import.meta.dirname, timeout: 10000
  })
  let log = '', answered = false
  child.stdout.setEncoding('utf8').on('data', chunk => {
    log += chunk
    const prompt = log.match(/Type "(fix duration r1 [a-f0-9-]+)"/)
    if (prompt && !answered) {
      answered = true
      child.stdin.end(answer(prompt[1]))
    }
  })
  child.stdin.write('challenge\n')
  const [code] = await once(child, 'close')
  assert.equal(code, 0, log)
  assert.ok(answered)
  return log
}

const complete = cmd => cmd + '\nrerun\n'
async function record(path, answer) {
  const log = await direct(answer, '--record', path)
  const bytes = readFileSync(path)
  const pin = digest(bytes)
  assert.ok(log.includes(pin))
  return { log, pin, packet: JSON.parse(bytes) }
}
function refused(path, pin) {
  const result = spawnSync(process.execPath, ['challenge.mjs', '--reopen', path, pin],
    { cwd: import.meta.dirname, encoding: 'utf8', input: '', timeout: 10000 })
  assert.equal(result.status, 1)
  assert.doesNotMatch(result.stdout, /passed/)
  return result.stdout + result.stderr
}

test('fresh process reopens only the measured challenge history for its pin', async () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'flight-record-'))
  const path = join(temp.path, 'flight')
  const { log, pin, packet } = await record(path, complete)
  const reopened = play('', '--reopen', path, pin)
  assert.match(reopened, /Reopened handoff: passed/)
  assert.deepEqual(reopened.match(/^[AB] .+$/gm), log.match(/^[AB] .+$/gm))
  assert.match(reopened, /A 225 minutes .*offset: 1\nB 225 minutes .*offset: 0/)
  assert.ok(packet.events.some(e => e.type === 'dissent'))
  const other = join(temp.path, 'other')
  await record(other, complete)
  assert.match(refused(other, pin), /pin mismatch/)
  // Supply a fresh digest to exercise semantics beyond the outer byte check.
  for (const [change, expected] of [
    [rows => rows.splice(-3, 1), /blocked/],
    [rows => rows.splice(rows.findIndex(e => e.type === 'challenge'), 1), /blocked/],
    [rows => { rows.at(-1).payload.record.outputs[0].minutes = 405 }, /handoff: failed/]
  ]) {
    const altered = structuredClone(packet)
    change(altered.events)
    const bytes = JSON.stringify(altered)
    writeFileSync(other, bytes)
    assert.match(refused(other, digest(bytes)), expected)
  }
})

test('stopping before direction or rerun leaves a non-passing archive', async () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'flight-stop-'))
  for (const [name, input] of [['choice', () => 'stop\n'], ['run', cmd => cmd + '\nstop\n']]) {
    const path = join(temp.path, name)
    const { log, pin } = await record(path, input)
    assert.match(log, /Stopped.*Not run/)
    assert.match(refused(path, pin), /handoff: blocked/)
  }
})

test('missing, bare, stale and substituted directions cannot create a build', async () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'flight-direction-'))
  let previous
  await direct(cmd => { previous = cmd; return 'stop\n' })
  for (const [name, answer] of [
    ['missing', () => ''], ['bare', () => 'fix duration'],
    ['revision', cmd => cmd.replace('r1', 'r2')],
    ['label', cmd => cmd.replace('duration', 'label')],
    ['other-run', () => previous]
  ]) {
    const { log, packet } = await record(join(temp.path, name), cmd =>
      name === 'missing' ? '' : answer(cmd) + '\nrerun\n')
    assert.doesNotMatch(log, /Direction:|r2 Proof:|passed/)
    assert.ok(packet.events.every(event => event.revision === 1))
  }
})

test('measurement rejects extra arguments before starting replay', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'measurement-args-'))
  const path = join(temp.path, 'history')
  for (const extra of [['--record', path], ['--reopen', path, 'a'.repeat(64)], ['extra']]) {
    const result = spawnSync(process.execPath, ['challenge.mjs', '--measurement', ...extra], {
      cwd: import.meta.dirname, encoding: 'utf8', timeout: 10000,
      input: 'reveal\nchallenge\nremove\nrerun\nrestore\nrerun\n'
    })
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /Challenge blocked: .*--measurement.*--record NEW_FILE.*--reopen FILE SHA256/)
    assert.throws(() => readFileSync(path), { code: 'ENOENT' })
  }
})
