import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { flight, bench, unrelated } from './scenarios.mjs'

for (const scenario of [flight, bench]) {
  test(scenario.name + ' reconstructs challenges and scoped results after SQLite restart', () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'iron-bird-'))
    const { history, seals } = scenario(join(dir.path, 'log.sqlite'))
    assert.deepEqual(seals.map(s => s.runId), [null, null])
    assert.equal(history.metrics.length, 1)
    assert.equal(history.metrics[0].upheld, 1)
    const [seed, finding] = history.traces
    assert.equal(seed.finding.payload.injected, true)
    assert.equal(seed.disposition.payload.outcome, 'overturned')
    assert.equal(seed.events[1].type, 'challenge')
    const records = trace => trace.events.filter(e => e.type === 'evidence').map(e => e.payload.record)
    if (scenario === flight) {
      assert.match(seed.rationale, /23:30-07:00.*06:15-04:00/)
      assert.ok(seed.events.some(e => e.type === 'dissent'))
      assert.deepEqual(records(finding).map(r => r.status), ['failed','stale','blocked','passed'])
      assert.equal(records(finding).at(-1).revision, 2)
    } else {
      const checks = records(seed)
      assert.deepEqual(checks.map(r => r.status), ['inconclusive','accepted','stale','stale','blocked','blocked'])
      assert.deepEqual(checks[0].interval, [10.01,10.07])
      assert.deepEqual(checks[1].interval, [10.02,10.04])
      assert.notEqual(checks[0].observation.id, checks[1].observation.id)
      assert.match(checks.at(-1).reason, /S2.*C/)
      const { current, original } = unrelated()
      assert.deepEqual(current, original)
    }
  })
}
