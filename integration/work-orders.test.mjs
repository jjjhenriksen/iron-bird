import test from 'node:test'
import assert from 'node:assert/strict'
import { workOrders } from './work-orders.mjs'

test('cancelled orders never launch; remaining work retains FIFO order', async () => {
  const calls = []
  const queue = workOrders(id => calls.push(id))
  queue.enqueue('cancelled')
  assert.equal(queue.cancel('cancelled'), true)
  assert.equal(queue.cancel('cancelled'), false)
  assert.equal(await queue.dequeue(), null)
  assert.deepEqual(calls, [])
  assert.throws(() => queue.enqueue('cancelled'), /fresh/)
  queue.enqueue('first')
  queue.enqueue('second')
  assert.equal(await queue.dequeue(), 'first')
  assert.deepEqual(calls, ['first'])
  assert.equal(await queue.dequeue(), 'second')
  assert.deepEqual(calls, ['first', 'second'])
})

test('in-flight work cannot be cancelled or claimed twice', async () => {
  const gate = Promise.withResolvers()
  let launches = 0
  const queue = workOrders(() => { launches++; return gate.promise })
  queue.enqueue('active')
  const running = queue.dequeue()
  assert.equal(queue.cancel('active'), false)
  assert.equal(await queue.dequeue(), null)
  gate.resolve()
  assert.equal(await running, 'active')
  assert.equal(launches, 1)
})

test('ambiguous launch failure never automatically retries', async () => {
  const queue = workOrders(() => { throw Error('lost acknowledgment') })
  queue.enqueue('uncertain')
  await assert.rejects(queue.dequeue(), /lost acknowledgment/)
  assert.equal(await queue.dequeue(), null)
  assert.throws(() => queue.enqueue('uncertain'), /fresh/)
})

test('cancelling a middle order during launch preserves both neighbors', async () => {
  const gate = Promise.withResolvers()
  const calls = []
  const queue = workOrders(id => {
    calls.push(id)
    if (id === 'active') return gate.promise
  })
  for (const id of ['active', 'first', 'withdrawn', 'last']) queue.enqueue(id)
  const running = queue.dequeue()
  assert.deepEqual(calls, ['active'])
  assert.equal(queue.cancel('withdrawn'), true)
  gate.resolve()
  assert.equal(await running, 'active')
  assert.equal(await queue.dequeue(), 'first')
  assert.equal(await queue.dequeue(), 'last')
  assert.equal(await queue.dequeue(), null)
  assert.deepEqual(calls, ['active', 'first', 'last'])
})
