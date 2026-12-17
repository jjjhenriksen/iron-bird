import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { runProfile } from './profile.mjs'

test('CLI cannot self-authorize from an environment flag', () => {
  const result = spawnSync(process.execPath, ['scripts/profile.mjs', 'live'], {
    encoding: 'utf8', env: { IRON_BIRD_LIVE: 'true' }
  })
  assert.equal(result.status, 1)
  assert.match(result.stdout, /profile=live mode=authorization-required/)
  assert.doesNotMatch(result.stdout, /mode=authorized\b/)
  assert.match(result.stderr, /Blocked/)
})

test('authorize every invocation before dispatch; no grant reuse or fallback', async () => {
  const events = []
  const log = text => events.push(text)
  const operation = () => events.push('synthetic dispatch')
  let grant = operation
  const host = { async authorize() { events.push('check'); return grant } }
  await runProfile('live', host, log)
  assert.deepEqual(events, [
    'profile=live mode=authorization-required', 'check',
    'profile=live mode=authorized', 'synthetic dispatch'
  ])
  for (grant of [undefined, false, true, 'yes']) {
    await assert.rejects(runProfile('live', host, log), /Blocked/)
  }
  await assert.rejects(runProfile('live', null, log), /Blocked/)
  await assert.rejects(runProfile('typo', host, log), /Unknown/)
  assert.equal(events.filter(e => e === 'synthetic dispatch').length, 1)
  grant = async () => { throw Error('operation failed') }
  await assert.rejects(runProfile('live', host, log), /operation failed/)
})
