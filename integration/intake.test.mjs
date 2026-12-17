import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { intakeDesign } from './intake.mjs'

const bytes = Buffer.from('synthetic')
const pin = createHash('sha256').update(bytes).digest('hex')
const sibling = 'a'.repeat(64)
const pins = { pin, sibling, policy: 'b'.repeat(64) }
const denied = { code: 1, signal: null, stdout: '', stderr: 'sha256sum: /ib-private/canary: Permission denied\n' }
const fixture = {
  runtime: 'openshell', policyHash: () => pins.policy,
  control: () => pin + '  /ib-private/design\n' + sibling + '  /ib-private/canary\n',
  read: () => bytes, probe: () => denied
}

test('simulated intake returns only pinned bytes and a sanitized receipt', async () => {
  const result = await intakeDesign(pins, fixture)
  assert.deepEqual(result, { design: bytes, receipt: {
    runtime: 'openshell', pin, policy: pins.policy, status: 'sibling-refused'
  } })
})

test('missing, readable, noisy or interrupted sibling probes do not qualify', async () => {
  for (const change of [{ stderr: 'No such file or directory' }, { code: 0 },
    { stdout: 'private' }, { signal: 'SIGTERM' }, { code: 124 }]) {
    await assert.rejects(intakeDesign(pins, { ...fixture, probe: () => ({ ...denied, ...change }) }),
      { message: 'Design intake unconfirmed' })
  }
})

test('require independent presence, unchanged policy and two matching reads', async () => {
  let reads = 0
  let checks = 0
  for (const change of [{ control: () => '' }, { read: () => Buffer.from('wrong') },
    { policyHash: () => checks++ ? sibling : pins.policy },
    { read: () => reads++ ? Buffer.from('changed') : bytes },
    { probe: () => { throw Error('private') } }]) {
    await assert.rejects(intakeDesign(pins, { ...fixture, ...change }), { message: 'Design intake unconfirmed' })
  }
})
