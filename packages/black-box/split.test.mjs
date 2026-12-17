import test from 'node:test'
import assert from 'node:assert/strict'
import { openBlackBox, memoryProvider, sqliteProvider } from './index.mjs'

const event = (id, type, payload) => ({
  schemaVersion: 1, projectId: 'bench', revision: 1, actor: 'reviewer',
  timestamp: '2026-12-16T12:00Z', source: 'synthetic', id, type, payload: { text: id, ...payload },
})
const history = [
  event('f', 'finding', { injected: false }),
  event('d', 'disposition', { findingId: 'f', outcome: 'disputed', evidenceIds: [] }),
  event('e', 'evidence', { findingId: 'f' }),
  event('u', 'disposition', { findingId: 'f', outcome: 'upheld', evidenceIds: ['e'] }),
]

for (const [name, create] of [['memory', memoryProvider], ['sqlite', () => sqliteProvider(':memory:')]]) {
  test(name + ': all batch splits preserve the trace and latest outcome', () => {
    function replay(...batches) {
      const box = openBlackBox({ provider: create() })
      try {
        for (const batch of batches) box.importJSON(JSON.stringify(batch))
        return [box.trace('bench', 'f'), box.metrics('bench')]
      } finally { box.close() }
    }
    const full = replay(history)
    assert.deepEqual(full[0].events, history)
    assert.equal(full[1][0].upheld, 1)
    for (let i = 0; i <= history.length; i++) {
      assert.deepEqual(replay(history.slice(0, i), history.slice(i)), full)
      for (let j = i; j <= history.length; j++) {
        assert.deepEqual(replay(history.slice(0, i), history.slice(i, j), history.slice(j)), full)
      }
    }
    assert.throws(() => replay(history.slice(2)), /Invalid finding link/)
  })
}
