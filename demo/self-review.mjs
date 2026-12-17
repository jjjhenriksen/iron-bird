// Node 24: node demo/self-review.mjs from the repository root.
// Evaluate a pinned, reviewed Iron Bird change, not arbitrary user code.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { flightContract, verifyFlight } from '../packages/proof/index.mjs'
import { openBlackBox, memoryProvider } from '../packages/black-box/index.mjs'

const revision = '36d666917a89cb2ce62a5f3fa0b71fc953c9e89f'
const projectId = 'iron-bird-cli-review'
using dir = mkdtempDisposableSync('./.review-')
const archive = execFileSync('git', ['archive', revision])
execFileSync('tar', ['-xf', '-', '-C', dir.path], { input: archive })
const output = execFileSync(process.execPath, ['demo/run.mjs', '--jsonl'],
  { cwd: dir.path, encoding: 'utf8', timeout: 15000 })
const [packet] = output.trim().split('\n').map(line => JSON.parse(line))
assert.equal(packet.projectId, 'synthetic-flight')
const events = packet.history.exported
assert.deepEqual(events.slice(0, packet.events.length), packet.events)
const revisions = events.filter(e => e.payload.findingId === 'duration' && e.type === 'evidence')
  .map(e => e.payload.record)
assert.deepEqual(revisions.map(r => r.status), ['failed', 'stale', 'blocked', 'passed'])
const cases = revisions.at(-1).cases
assert.equal(cases.length, 2)
const result = verifyFlight(flightContract(projectId, revision), {
  authorized: true,
  runner: ({ id, departure, arrival }) =>
    cases.find(c => c.id === id && c.departure === departure && c.arrival === arrival).actual
})
const box = openBlackBox({ provider: memoryProvider() })
try {
  box.append({ schemaVersion: 1, id: 'cli-replay', projectId, revision,
    timestamp: result.recordedAt, actor: 'integration', source: 'demo/self-review.mjs',
    type: 'decision', payload: {
      text: 'Automated review of synthetic CLI export, not a live Checkride or release decision.',
      alternatives: ['Reject missing history or mismatched outputs'],
      rationale: 'Compared reopened events with the packet and checked both exported outputs against CR-001.',
      stdoutSHA256: createHash('sha256').update(output).digest('hex'), result
    } })
  console.log(JSON.stringify(JSON.parse(box.exportJSON(projectId)), null, 2))
  assert.equal(result.status, 'passed')
} finally { box.close() }
