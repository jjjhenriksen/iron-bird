import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import { openDesigns } from '../packages/core/design-fork.mjs'

const base = { schemaVersion: 1, projectId: 'bench', id: 'A', revision: 1,
  text: 'Span 1 m', parent: null }

async function editor(t, history, text) {
  const worker = new Worker(`
    const { parentPort, workerData } = require('node:worker_threads')
    parentPort.once('message', pin => {
      const edit = { pin, text: workerData }
      parentPort.once('message', () => parentPort.postMessage(edit))
      parentPort.postMessage('ready')
    })
  `, { eval: true, workerData: text })
  t.after(() => worker.terminate())
  const receive = () => once(worker, 'message', { signal: t.signal })
  const ready = receive()
  worker.postMessage(history.read(base))
  assert.deepEqual(await ready, ['ready'])
  return async () => {
    const submitted = receive()
    worker.postMessage('submit')
    const [request] = await submitted
    assert.deepEqual(request, { pin: base, text })
    return request
  }
}

function verify(rows, winner) {
  const expected = { ...base, revision: 2, text: winner }
  assert.deepEqual(rows, [base, expected], 'History lost an edit')
  assert.deepEqual(openDesigns(rows).read(expected), expected)
}

for (const order of [[2, 3], [3, 2]]) {
  test('same-base edits, arrival order ' + order.join(' then '), { timeout: 10000 }, async t => {
    const history = openDesigns([base])
    const texts = order.map(span => 'Span ' + span + ' m')
    // Both independent clients hold edits before the shared writer sees either.
    const clients = await Promise.all(texts.map(text => editor(t, history, text)))
    const first = await clients[0]()
    assert.equal(history.edit(first.pin, first.text).revision, 2)
    const second = await clients[1]()
    assert.throws(() => history.edit(second.pin, second.text),
      { name: 'TypeError', message: 'Invalid design revision' })
    verify(JSON.parse(history.save()), first.text)

    // A stale writer replacing the whole file produces valid but wrong history.
    const stale = openDesigns([base])
    stale.edit(second.pin, second.text)
    const overwritten = JSON.parse(stale.save())
    assert.throws(() => verify(overwritten, first.text), /History lost an edit/)
  })
}
