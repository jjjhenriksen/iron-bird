import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { reviewerLauncher } from './reviewer.mjs'
import { reconcilePending } from './reconcile.mjs'

test('fresh coordinator recovers the original pending run with one lookup', async () => {
  const pin = createHash('sha256').update('fixture').digest('hex')
  let launches = 0
  const launch = reviewerLauncher({ run({ sessionKey }) {
    launches++
    return { sessionKey, runId: 'original' }
  } }, 'reviewer', pin)
  const handle = await launch({ taskId: 't', reviewerId: 'r', scope: 'test',
    revision: 1, snapshot: 'fixture', pin })
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { readFileSync } from 'node:fs'
    import { reconcilePending } from './reconcile.mjs'
    const saved = JSON.parse(readFileSync(0, 'utf8'))
    const calls = []
    const result = await reconcilePending(saved, request => { calls.push(request); return saved })
    console.log(JSON.stringify({ calls, result }))
  `], { cwd: import.meta.dirname, input: JSON.stringify(handle), timeout: 10000 })
  assert.equal(launches, 1)
  assert.deepEqual(JSON.parse(output), { calls: [{ runId: 'original' }],
    result: { taskId: 't', runId: 'original', status: 'pending' } })
})

test('unknown, failed or misbound lookups cannot confirm completion', async () => {
  const saved = { taskId: 't', runId: 'original', sessionKey: 'private', status: 'pending' }
  for (const patch of [{ status: 'unknown' }, { runId: 'other' }, { sessionKey: 'other' },
    { taskId: 'other' }, null]) {
    const result = await reconcilePending(saved, () => {
      if (!patch) throw Error('private diagnostic')
      return { ...saved, status: 'ok', ...patch }
    })
    assert.deepEqual(result, { taskId: 't', runId: 'original', status: 'unresolved' })
  }
  for (const status of ['ok', 'error']) {
    assert.equal((await reconcilePending(saved, () => ({ ...saved, status }))).status, status)
  }
})

test('contradictory host observations stay unresolved without exposing diagnostics', async () => {
  const saved = { taskId:'t', runId:'original', sessionKey:'private', status:'pending' }
  for (const patch of [{ error:'private' }, { pendingError:true }, { yielded:true },
    { missingScope:true }, { retryableTransportError:true }, { stopReason:'length' },
    { status:'pending', endedAt:123 }, { status:'pending', terminalReply:{} }]) {
    const result = await reconcilePending(saved, () => ({ ...saved, status:'ok', ...patch }))
    assert.deepEqual(result, { taskId:'t', runId:'original', status:'unresolved' })
  }
  const failed = await reconcilePending(saved, () => ({ ...saved, status:'error', error:'private' }))
  assert.deepEqual(failed, { taskId:'t', runId:'original', status:'error' })
})
