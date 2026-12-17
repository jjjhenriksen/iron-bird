import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { reviewerLauncher } from './reviewer.mjs'
import { observationCandidate } from './observation-candidate.mjs'

const valid = { count:2, matched:[[1,-1],[3,5]], minY:-1, maxY:5 }
const json = JSON.stringify(valid)
async function read(body, clip = false) {
  const snapshot = 'synthetic'
  const pin = createHash('sha256').update(snapshot).digest('hex')
  let text
  const launch = reviewerLauncher({
    run({ message, sessionKey }) {
      text = body + '\n' + message.split('\n').at(-1)
      if (clip) text = text.slice(0,-1)
      return { sessionKey, runId:'run' }
    },
    waitForRun: () => ({ status:'ok', terminalReply:{ disposition:'visible', text } })
  }, 'reviewer', pin)
  return observationCandidate(await launch({ taskId:'t', reviewerId:'stats', scope:'rows',
    revision:1, snapshot, pin }))
}

test('accept a complete numerical body only after launch-specific termination', async () => {
  assert.deepEqual(await read(json), { taskId:'t', ...valid })
  await assert.rejects(read(json, true), /candidate unavailable/)
})

test('reject ambiguous, malformed and inconsistent reports without disclosing prose', async () => {
  const patches = [{ count:3 }, { minY:0 }, { maxY:6 }, { extra:true },
    { matched:[[0,-1],[3,5]] }, { matched:[[2,-1],[2,5]] }, { matched:[[3,-1],[1,5]] },
    { matched:[[1,-1],[3,'5']] }, { count:0, matched:[] }]
  for (const text of [json + ' private', '**' + json + '**', '{"count":3,' + json.slice(1),
    ...patches.map(patch => JSON.stringify({ ...valid, ...patch }))]) {
    await assert.rejects(read(text), { message:'Invalid observation candidate' })
  }
})
