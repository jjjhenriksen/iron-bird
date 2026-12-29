import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { postgresStore } from './storage.mjs'

const connectionString = process.env.IRON_BIRD_TEST_POSTGRES_URL
const first = { schemaVersion: 1, projectId: 'test lab', id: 'trial', revision: 1, name: 'Arm',
  claims: [], dependencies: [], evidence: [], configurations: [] }

test('PostgreSQL commits exactly one head and ordered event per accepted revision', {
  skip: !connectionString && 'set IRON_BIRD_TEST_POSTGRES_URL to a disposable database',
  timeout: 30_000
}, async () => {
  const { Pool } = (await import(process.env.IRON_BIRD_TEST_PG_MODULE ?? 'pg')).default
  const schema = 'ib_test_' + randomUUID().replaceAll('-', '')
  const admin = new Pool({ connectionString })
  let pools = []
  try {
    await admin.query(`CREATE SCHEMA ${schema}`)
    const connect = () => {
      const pool = new Pool({ connectionString, options: `-c search_path=${schema}`, max: 1 })
      pools.push(pool)
      return pool
    }
    const writerA = connect()
    const writerB = connect()
    const [a, b] = await Promise.all([postgresStore(writerA), postgresStore(writerB)])
    assert.equal(await a.read(first.projectId, first.id), null)
    assert.equal(await a.write(first, 0), 1)
    const other = { ...first, id: 'other' }
    assert.equal(await a.write(other, 0), 1)

    const drafts = ['Left', 'Right'].map(name => ({ ...first, name, revision: 2 }))
    const [baseA, baseB] = await Promise.all([a.read(first.projectId, first.id), b.read(first.projectId, first.id)])
    assert.deepEqual([baseA, baseB], [first, first])
    const raced = await Promise.allSettled([a.write(drafts[0], baseA.revision), b.write(drafts[1], baseB.revision)])
    const accepted = raced.findIndex(r => r.status === 'fulfilled')
    assert.notEqual(accepted, -1)
    const winner = drafts[accepted]
    assert.equal(raced[accepted].value, 2)
    assert.equal(raced[1 - accepted].status, 'rejected')
    assert.match(raced[1 - accepted].reason.message, /^Stale revision$/)

    const before = await b.events(first.projectId)
    assert.deepEqual(before, [first, other, winner].map((manifest, i) => ({ sequence: i + 1, manifest })))
    assert.deepEqual(await a.events('other project'), [])
    await assert.rejects(a.write({ ...winner, revision: 3 }, 2, {}), /manifests only/)

    await writerA.query(`ALTER TABLE ib_core_project_events ADD CONSTRAINT fixture_reject_event
      CHECK (body::jsonb->>'name' <> 'Fail event')`)
    await assert.rejects(a.write({ ...winner, revision: 3, name: 'Fail event' }, 2), { code: '23514' })
    assert.deepEqual(await b.read(first.projectId, first.id), winner)
    assert.deepEqual(await b.events(first.projectId), before)
    a.close()
    b.close()
    await assert.rejects(a.read(first.projectId, first.id), /Closed store/)
    await Promise.all(pools.map(pool => pool.end()))
    pools = []

    const reopened = await postgresStore(connect())
    assert.deepEqual(await reopened.read(first.projectId, first.id), winner)
    assert.deepEqual(await reopened.events(first.projectId), before)
    const next = { ...winner, revision: 3, name: 'Recovered' }
    assert.equal(await reopened.write(next, 2), 3)
    const after = await reopened.events(first.projectId)
    assert.deepEqual(after.slice(0, -1), before)
    assert.ok(after.at(-1).sequence > before.at(-1).sequence)
    assert.deepEqual(after.at(-1).manifest, next)
    // Cross the single-digit boundary. A text sort would put 10 before 2.
    const expected = after.map(row => row.manifest)
    for (let revision = 4; revision <= 12; revision++) {
      const manifest = { ...next, revision }
      await reopened.write(manifest, revision - 1)
      expected.push(manifest)
    }
    const history = await reopened.events(first.projectId)
    assert.deepEqual(history.map(row => row.manifest), expected)
    assert.ok(history.every((row, i) => i === 0 || row.sequence > history[i - 1].sequence))
    reopened.close()
  } finally {
    try {
      await Promise.all(pools.map(pool => pool.end()))
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
    } finally {
      await admin.end()
    }
  }
})
