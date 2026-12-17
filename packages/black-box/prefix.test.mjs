import test from 'node:test'
import assert from 'node:assert/strict'
import { memoryProvider, sqliteProvider } from './providers.mjs'

for (const [name, create] of [['memory', memoryProvider], ['sqlite', () => sqliteProvider(':memory:')]]) {
  test(name + ': appending batches preserves every prior row at its original index', t => {
    const store = create()
    t.after(() => store.close())
    const expected = []
    for (const ids of [[], ['b', 'a'], [], ['d'], ['f', 'e', 'c'], []]) {
      const rows = ids.map(id => JSON.stringify({ id, text: 'fixture ' + id }))
      store.commit('bench', expected.length, rows)
      const actual = store.read('bench')
      expected.forEach((row, i) => assert.equal(actual[i], row))
      expected.push(...rows)
      assert.deepEqual(actual, expected)
    }
  })
}
