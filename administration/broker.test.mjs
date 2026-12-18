import test from 'node:test'
import assert from 'node:assert/strict'
import { sandboxBroker } from './broker.mjs'

const dummy = 'dummy-host-only-canary'
const target = 'fixture:materials'
const operation = 'check-availability'

test('only the bound operation reaches the credential-checking fixture', async () => {
  let calls = 0
  const { request, audit } = sandboxBroker(dummy, (...args) => {
    calls++
    return args.length === 1 && args[0] === dummy
  })
  const guest = []
  for (const args of [['fixture:other', operation], [target, 'edit'],
    [target + '/' + dummy, operation], [{ toString: () => target }, operation]]) {
    guest.push(await request(...args))
    assert.equal(guest.at(-1).status, 'denied')
  }
  assert.equal(calls, 0)
  guest.push(await request(target, operation))
  assert.deepEqual(guest.at(-1), { synthetic: true, status: 'available' })
  assert.equal(calls, 1)
  assert.deepEqual(audit(), ['denied', 'denied', 'denied', 'denied', 'available'])
  assert.ok(!JSON.stringify([guest, audit()]).includes(dummy))
})

test('response echoes and rejected promises cannot leak through guest or audit', async () => {
  for (const lookup of [value => value, value => ({ available: true, value }),
    async value => { throw Error(value) }]) {
    const { request, audit } = sandboxBroker(dummy, lookup)
    const output = await request(target, operation)
    assert.deepEqual(output, { synthetic: true, status: 'failed' })
    assert.deepEqual(audit(), ['failed'])
    assert.ok(!JSON.stringify([output, audit()]).includes(dummy))
  }
})
