import assert from 'node:assert/strict'
import test from 'node:test'
import { tenantRegistry } from '../administration/tenants.mjs'

function check(surface, value, own, peer) {
  const data = surface === 'export' ? JSON.parse(value) : value
  assert.ok(!JSON.stringify(data).includes(peer.payload.text), surface + ': peer marker')
  assert.deepEqual(data, surface === 'inspector' ? own : [own])
}

for (const order of ['ABA', 'BAB']) {
  test(order + ': identical local IDs, fresh sessions, shared evidence service', () => {
    const { provision, evidence } = tenantRegistry()
    const tenants = new Map()
    for (const name of ['A', 'B']) {
      const host = provision(name, 'flight')
      const event = { schemaVersion: 1, projectId: 'rig', id: 'decision', revision: 'B',
        type: 'decision', actor: 'engineer', timestamp: '2026-12-16T12:00-08:00', source: 'drawing',
        payload: { text: 'probe-' + name, alternatives: ['Defer'], rationale: 'Inspect' } }
      host.append(event)
      tenants.set(name, { host, event })
    }
    const seen = new Set()
    for (const name of order) {
      const { host, event } = tenants.get(name)
      const peer = tenants.get(name === 'A' ? 'B' : 'A').event
      const session = host.issue('learner', 'same-user')
      assert.ok(!seen.has(session))
      seen.add(session)
      const results = {
        search: evidence.search(session, 'rig', 'probe-'),
        inspector: evidence.inspect(session, 'rig', 'decision'),
        export: evidence.exportJSON(session, 'rig')
      }
      assert.deepEqual(evidence.search(session, 'rig', peer.payload.text), [])
      for (const [surface, value] of Object.entries(results)) {
        check(surface, value, event, peer)
        const contaminated = surface === 'inspector' ? { ...value, extra: peer.payload.text } :
          surface === 'export' ? JSON.stringify([...JSON.parse(value), peer]) : [...value, peer]
        assert.throws(() => check(surface, contaminated, event, peer),
          { message: surface + ': peer marker' })
      }
    }
  })
}
