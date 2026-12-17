import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { reviewerLauncher, reviewerCandidate } from '../integration/reviewer.mjs'

const snapshot = 'synthetic'
const pin = createHash('sha256').update(snapshot).digest('hex')
const task = { taskId: 't', reviewerId: 'r', scope: 'fit', revision: 1, snapshot, pin }
const outcomes = ['pending', 'timeout', 'ok', 'error']
const traces = outcomes.flatMap(first => first === 'ok' || first === 'error'
  ? [[first]] : outcomes.map(second => [first, second]))

async function check(trace, duplicateAt) {
  let handle, ending, duplicate, launches = 0
  const waits = []
  const collect = () => reviewerCandidate(handle).catch(error => error.message)
  const host = {
    run({ sessionKey, message }) {
      launches++
      ending = message.split('\n').at(-1)
      return { sessionKey, runId: 'one' }
    },
    waitForRun({ runId }) {
      const index = waits.length
      waits.push(runId)
      if (index === duplicateAt) duplicate = collect()
      const status = trace[index]
      return status === 'ok'
        ? { status, terminalReply: { disposition: 'visible', text: 'fit\n' + ending } }
        : { status }
    }
  }
  handle = await reviewerLauncher(host, 'reviewer', pin)(task)
  const primary = await collect()
  if (duplicateAt === trace.length) duplicate = collect()
  const denied = 'Reviewer candidate unavailable'
  assert.equal(await duplicate, denied)
  assert.equal(launches, 1)
  assert.deepEqual(waits, trace.map(() => 'one'))
  assert.deepEqual(primary, trace.at(-1) === 'ok' ? { taskId: 't', text: 'fit' } : denied)
}

for (const trace of traces) {
  for (let i = 0; i <= trace.length; i++) {
    test('collector ' + trace.join('/') + ' duplicate at ' + i, () => check(trace, i))
  }
}
