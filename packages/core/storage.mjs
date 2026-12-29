import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { statSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { decodeManifest, encodeManifest } from './index.mjs'

function key(projectId, id) {
  if (![projectId, id].every(x => typeof x === 'string' && x.trim()))
    throw TypeError('Expected project and snapshot IDs')
  return JSON.stringify([projectId, id])
}

// Validate the detached data that will actually be persisted, not caller objects.
function checkPlan(plan, manifest) {
  const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k))
  const label = x => typeof x === 'string' && x.length && x === x.trim()
  if (!exact(plan, ['projectId', 'snapshotId', 'revision', 'scope', 'assemblies']) ||
      plan.projectId !== manifest.projectId || plan.snapshotId !== manifest.id ||
      plan.revision !== manifest.revision)
    throw TypeError('Invalid responsibility pins or fields')
  if (!label(plan.scope) || !Array.isArray(plan.assemblies) || !plan.assemblies.length)
    throw TypeError('Expected scope and assemblies')
  const seen = new Set()
  for (const row of plan.assemblies) {
    if (!exact(row, ['assemblyId', 'owner']) || !label(row.assemblyId) ||
        !label(row.owner) || seen.has(row.assemblyId))
      throw TypeError('Expected unique assembly IDs and owners')
    seen.add(row.assemblyId)
  }
  return plan
}

function projectRecord({ body, plan }) {
  const manifest = decodeManifest(body)
  if (plan === null) return { manifest }
  return { manifest, responsibility: checkPlan(JSON.parse(plan), manifest) }
}

function checkPair(pair, projectId, revision) {
  const { criterion, proof } = pair ?? {}
  const text = x => typeof x === 'string' && x.trim().length > 0
  const pinned = x => x?.schemaVersion === 1 && x.projectId === projectId &&
    x.revision === revision && text(x.id)
  if (!pinned(criterion) || !pinned(proof) || !pinned(proof.contract) ||
      proof.contractId !== criterion.id || proof.contract.id !== criterion.id ||
      proof.contractRevision !== revision)
    throw TypeError('Invalid criterion or Proof pins')
  if (![criterion.quantity, criterion.condition, criterion.unit, criterion.method,
        proof.reason].every(text) || !Number.isFinite(criterion.limit) ||
      !['<', '<=', '>', '>='].includes(criterion.comparator) ||
      !['accepted', 'rejected', 'inconclusive', 'blocked'].includes(proof.status))
    throw TypeError('Expected measurable criterion and Proof evaluation')
  return pair
}

function nextManifest(snapshot, expected) {
  const json = encodeManifest(snapshot)
  const { projectId, id, revision } = decodeManifest(json)
  if (!Number.isSafeInteger(expected) || expected < 0 ||
      !Number.isSafeInteger(revision) || revision !== expected + 1)
    throw TypeError('Expected next numeric revision')
  return { json, projectId, id, revision }
}

function checkHistory(k, projectId, head, rows) {
  const project = JSON.stringify(projectId)
  const [, snapshotId] = JSON.parse(k)
  const invalid = () => { throw Error('Project history is inconsistent. Restore a verified backup before saving.') }
  let revision = 0
  let latest
  // Sequence numbers span every snapshot. Only this key's revisions must be contiguous.
  for (const row of rows) {
    let manifest
    try {
      const event = JSON.parse(row.body)
      if (row.project !== project && event.projectId !== projectId) continue
      if (event.id !== snapshotId) continue
      manifest = decodeManifest(row.body)
    } catch {
      if (row.project === project) invalid()
      continue
    }
    if (row.project !== project || key(manifest.projectId, manifest.id) !== k ||
        manifest.revision !== revision + 1) invalid()
    revision++
    latest = row.body
  }
  if (head ? !revision || revision !== head.rev || latest !== head.body : revision !== 0) invalid()
}

function adapter(get, commit, dispose, events, current, findPair) {
  let closed = false
  function ready() {
    if (closed) throw Error('Closed store')
  }
  return {
    ...(events && {
      readPair(projectId, id, revision, criterionId) {
        ready()
        if (!Number.isSafeInteger(revision) || revision < 1 ||
            typeof criterionId !== 'string' || !criterionId.trim())
          throw TypeError('Expected exact revision and criterion ID')
        const row = findPair(key(projectId, id), revision)
        if (!row) return null
        const pair = checkPair(JSON.parse(row.payload), projectId, revision)
        return pair.criterion.id === criterionId ? pair : null
      },
      readProject(projectId, id) {
        ready()
        const row = current(key(projectId, id))
        return row ? projectRecord(row) : null
      },
      events(projectId) {
        ready()
        if (typeof projectId !== 'string' || !projectId.trim())
          throw TypeError('Expected project ID')
        return events(JSON.stringify(projectId))
      }
    }),
    read(projectId, id) {
      ready()
      const json = get(key(projectId, id))
      return json === undefined ? null : decodeManifest(json)
    },
    write(snapshot, expected, responsibility, pair) {
      ready()
      const { json, projectId, id, revision } = nextManifest(snapshot, expected)
      let plan
      if (responsibility !== undefined) {
        if (!events) throw TypeError('Responsibility requires SQLite')
        plan = JSON.stringify(responsibility)
        checkPlan(JSON.parse(plan), { projectId, id, revision })
      }
      let payload
      if (pair !== undefined) {
        if (!events) throw TypeError('Pair requires SQLite')
        payload = JSON.stringify(pair)
        checkPair(JSON.parse(payload), projectId, revision)
      }
      if (!commit(key(projectId, id), expected, revision, json, projectId, plan, payload))
        throw Error('Stale revision')
      return revision
    },
    close() {
      if (!closed) dispose()
      closed = true
    }
  }
}

export function memoryStore() {
  const rows = new Map()
  return adapter(k => rows.get(k)?.json, (k, expected, revision, json) => {
    if ((rows.get(k)?.revision ?? 0) !== expected) return false
    rows.set(k, { revision, json })
    return true
  }, () => rows.clear())
}

// A conflict guard, not a credential. Pin the host's file (even a byte-for-byte
// copy is a different target) and only this snapshot's history. No raw file
// identity or earlier records leave the transaction.
function projectEditToken(db, k) {
  const hash = createHash('sha256')
  try {
    const { dev, ino, birthtimeNs } = statSync(db.location(), { bigint: true })
    if (!ino) throw Error()
    hash.update(JSON.stringify(['project-edit-v1', String(dev), String(ino), String(birthtimeNs), k]))
  } catch { throw Error('Cannot verify the Project store. Ask the host to check storage.') }
  const head = db.prepare('SELECT rev, body FROM ib_heads WHERE k = ?').get(k)
  hash.update(JSON.stringify(head))
  const [projectId, snapshotId] = JSON.parse(k)
  const history = db.prepare(`SELECT e.body, r.plan, p.payload FROM ib_project_events e
    LEFT JOIN ib_responsibilities r USING (seq)
    LEFT JOIN ib_pairs p USING (seq)
    WHERE e.project = ? ORDER BY e.seq`)
  for (const event of history.iterate(JSON.stringify(projectId))) {
    if (JSON.parse(event.body).id === snapshotId) hash.update(JSON.stringify(event))
  }
  return hash.digest('hex')
}

export function sqliteStore(file) {
  return openStore(file)
}

// Project only: hold the write transaction from the read of the old manifest
// through the guarded append. Closing without writing rolls the read back.
export function sqliteProjectEditor(file, revision, editToken) {
  if (!Number.isSafeInteger(revision) || revision < 0) throw TypeError('Expected a Project revision')
  if (revision > 0) {
    try { if (!rollbackFile(file)) throw Error() }
    catch { throw Error('Cannot verify the Project store. Ask the host to check storage and request a new edit decision.') }
  }
  const edit = { revision, editToken }
  const store = openStore(file, edit)
  return {
    readProject: store.readProject,
    write(snapshot, pair) {
      store.write(snapshot, revision, undefined, pair)
      return edit.nextToken
    },
    close: store.close
  }
}

function openStore(file, edit) {
  const existing = edit?.revision > 0
  const db = new DatabaseSync(existing ? pathToFileURL(file).href + '?mode=rw' : file)
  try {
    if (existing) db.exec('BEGIN IMMEDIATE')
    else db.exec(`CREATE TABLE IF NOT EXISTS ib_heads (k TEXT PRIMARY KEY, rev INTEGER NOT NULL, body TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ib_project_events (
      seq INTEGER PRIMARY KEY, project TEXT NOT NULL, body TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ib_project_order ON ib_project_events(project, seq);
    CREATE TABLE IF NOT EXISTS ib_responsibilities (
      seq INTEGER PRIMARY KEY REFERENCES ib_project_events(seq),
      k TEXT NOT NULL, rev INTEGER NOT NULL, plan TEXT NOT NULL, UNIQUE(k, rev)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS ib_pairs (
      seq INTEGER PRIMARY KEY REFERENCES ib_project_events(seq),
      k TEXT NOT NULL, rev INTEGER NOT NULL, payload TEXT NOT NULL, UNIQUE(k, rev)
    ) STRICT`)
    const savePair = db.prepare('INSERT INTO ib_pairs(seq, k, rev, payload) VALUES (?, ?, ?, ?)')
    const findPair = db.prepare('SELECT payload FROM ib_pairs WHERE k = ? AND rev = ?')
    const savePlan = db.prepare('INSERT INTO ib_responsibilities(seq, k, rev, plan) VALUES (?, ?, ?, ?)')
    const current = db.prepare(`SELECT body, plan FROM ib_heads
      LEFT JOIN ib_responsibilities USING (k, rev) WHERE k = ?`)
    const append = db.prepare('INSERT INTO ib_project_events(project, body) VALUES (?, ?)')
    const history = db.prepare(`SELECT seq, body, plan FROM ib_project_events
      LEFT JOIN ib_responsibilities USING (seq) WHERE project = ? ORDER BY seq`)
    const get = db.prepare('SELECT body FROM ib_heads WHERE k = ?')
    const create = db.prepare('INSERT INTO ib_heads VALUES (?, ?, ?) ON CONFLICT(k) DO NOTHING')
    const update = db.prepare('UPDATE ib_heads SET rev = ?, body = ? WHERE k = ? AND rev = ?')
    const headAt = db.prepare('SELECT rev, body FROM ib_heads WHERE k = ?')
    const ordered = db.prepare('SELECT project, body FROM ib_project_events ORDER BY seq')
    function commit(k, expected, revision, json, projectId, plan, payload) {
      if (!db.isTransaction) db.exec('BEGIN IMMEDIATE')
      try {
        checkHistory(k, projectId, headAt.get(k), ordered.iterate())
        if (edit && expected > 0) {
          if (headAt.get(k)?.rev !== expected) throw Error('Stale revision')
          if (edit.editToken !== projectEditToken(db, k)) {
            const error = Error('Cannot match this edit to the original store and snapshot. Check the target and request a new edit decision. Never refresh a pending edit.')
            error.code = 'PROJECT_EDIT_MISMATCH'
            throw error
          }
        }
        const result = expected === 0 ? create.run(k, revision, json) : update.run(revision, json, k, expected)
        if (result.changes === 1) {
          const event = append.run(JSON.stringify(projectId), json)
          if (event.changes !== 1) throw Error('Project event not recorded')
          if (plan !== undefined && savePlan.run(event.lastInsertRowid, k, revision, plan).changes !== 1)
            throw Error('Responsibility not recorded')
          if (payload !== undefined && savePair.run(event.lastInsertRowid, k, revision, payload).changes !== 1)
            throw Error('Pair not recorded')
          if (edit) edit.nextToken = projectEditToken(db, k)
        }
        db.exec('COMMIT')
        return result.changes === 1
      } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK')
        throw error
      }
    }
    return adapter(k => get.get(k)?.body, commit, () => db.close(),
      project => history.all(project).map(row => ({ sequence: row.seq, ...projectRecord(row) })),
      k => current.get(k), (k, rev) => findPair.get(k, rev))
  } catch (error) {
    db.close()
    throw error
  }
}

// Only the trusted host picks the file and projects. Give callers just the function.
export function sqliteNameLookup(file, projectIds) {
  if (!Array.isArray(projectIds) || !projectIds.length)
    throw TypeError('Expected a private project scope')
  const allowed = new Set(projectIds)
  for (const id of allowed)
    if (typeof id !== 'string' || !id.trim()) throw TypeError('Invalid project scope')

  return function lookup(name) {
    if (typeof name !== 'string' || !name.trim()) throw TypeError('Expected a project name')
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      // One statement sees one snapshot. Do not open the schema-writing adapter.
      let match = null
      for (const { k, rev, body } of db.prepare('SELECT k, rev, body FROM ib_heads').iterate()) {
        const [projectId] = JSON.parse(k)
        if (!allowed.has(projectId)) continue
        const manifest = decodeManifest(body)
        if (key(manifest.projectId, manifest.id) !== k ||
            !Number.isSafeInteger(rev) || rev < 1 || rev !== manifest.revision)
          throw Error('Invalid project head')
        if (manifest.name !== name) continue
        if (match) return { status: 'ambiguous' }
        match = { projectId, snapshotId: manifest.id, revision: rev }
      }
      return match
    } finally {
      db.close()
    }
  }
}

// A read-only SQLite connection can still create WAL sidecars. Check the
// stable host file in a child: closing a raw fd here can release POSIX locks.
function rollbackFile(file) {
  if (process.permission) return false
  return execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { openSync, readFileSync, readSync, fstatSync } from 'node:fs'
    const fd = openSync(readFileSync(0, 'utf8'), 'r')
    const header = Buffer.alloc(20)
    if (fstatSync(fd).isFile() && readSync(fd, header, 0, 20, 0) === 20 &&
        header[18] === 1 && header[19] === 1) process.stdout.write('rollback')
  `], { input: file, env: {}, encoding: 'utf8', timeout: 2000,
    maxBuffer: 1024, stdio: ['pipe', 'pipe', 'ignore'] }) === 'rollback'
}

// The host supplies a stable existing file and binds the permitted projects.
export function sqliteProjectReader(file, projectIds, { forEdit = false } = {}) {
  const valid = x => typeof x === 'string' && x.length && x === x.trim() && !x.includes('\0')
  if (!valid(file) || !Array.isArray(projectIds) || !projectIds.length ||
      new Set(projectIds).size !== projectIds.length || !Array.from(projectIds).every(valid))
    throw TypeError('Expected private Project storage and project scope')
  const allowed = new Set(projectIds)
  return function readProject(projectId, snapshotId, revision = 0) {
    if (!valid(projectId) || !valid(snapshotId) || !Number.isSafeInteger(revision) || revision < 0)
      throw TypeError('Expected project, snapshot and revision')
    if (!allowed.has(projectId)) return null
    try {
      if (!rollbackFile(file)) throw Error()
      const db = new DatabaseSync(file, { readOnly: true })
      try {
        db.exec('BEGIN')
        const tables = db.prepare("SELECT name FROM main.sqlite_schema WHERE type = 'table'").all()
        const names = new Set(tables.map(row => row.name))
        if (!['ib_heads', 'ib_responsibilities', 'ib_project_events', 'ib_pairs'].every(name => names.has(name)))
          throw Error()
        db.prepare('SELECT seq, project, body FROM ib_project_events LIMIT 0')
        db.prepare('SELECT seq, k, rev, payload FROM ib_pairs LIMIT 0')
        const rows = db.prepare(`SELECT h.rev, h.body, r.seq, r.plan
          FROM ib_heads h LEFT JOIN ib_responsibilities r USING (k, rev)
          WHERE h.k = ? LIMIT 2`).all(key(projectId, snapshotId))
        if (!rows.length) return null
        const [row] = rows
        const record = projectRecord(row)
        const { manifest } = record
        if (rows.length !== 1 || manifest.projectId !== projectId || manifest.id !== snapshotId ||
            !Number.isSafeInteger(row.rev) || row.rev < 1 || manifest.revision !== row.rev ||
            (row.seq !== null && row.plan === null)) throw Error()
        if (revision !== 0 && revision !== row.rev) return null
        if (forEdit) record.editToken = projectEditToken(db, key(projectId, snapshotId))
        return record
      } finally { db.close() }
    } catch {
      throw Error('Cannot read Project storage. Ask the host to check the existing private rollback-journal database.')
    }
  }
}

export function sqlitePairLookup(file, projectIds) {
  const valid = x => typeof x === 'string' && x.length && x === x.trim() && !x.includes('\0')
  if (!valid(file) || !Array.isArray(projectIds) || !projectIds.length ||
      new Set(projectIds).size !== projectIds.length || !Array.from(projectIds).every(valid))
    throw TypeError('Expected private pair storage and project scope')
  const allowed = new Set(projectIds)
  return function lookup(projectId, snapshotId, revision) {
    if (!valid(projectId) || !valid(snapshotId) || !Number.isSafeInteger(revision) || revision < 1)
      throw TypeError('Expected exact project, snapshot and revision')
    if (!allowed.has(projectId)) return null
    try {
      if (!rollbackFile(file)) throw Error()
      const db = new DatabaseSync(file, { readOnly: true })
      try {
        const rows = db.prepare(`SELECT p.payload, e.project, e.body FROM ib_pairs p
          LEFT JOIN ib_project_events e ON e.seq = p.seq
          WHERE p.k = ? AND p.rev = ? LIMIT 2`).all(key(projectId, snapshotId), revision)
        if (!rows.length) return null
        const [{ payload, project, body }] = rows
        const manifest = decodeManifest(body)
        if (rows.length !== 1 || project !== JSON.stringify(projectId) ||
            manifest.projectId !== projectId || manifest.id !== snapshotId ||
            manifest.revision !== revision) throw Error()
        const pair = checkPair(JSON.parse(payload), projectId, revision)
        checkObservation(pair.proof)
        return pair
      } finally { db.close() }
    } catch {
      throw Error('Cannot verify the stored pair. Ask the host to check the private rollback-journal database.')
    }
  }
}

function checkObservation({ status, contract, observation: reading }) {
  if (status === 'blocked' && reading === undefined) return
  const text = value => typeof value === 'string' && value.trim().length > 0
  const scope = ['specimenId', 'designRevision', 'asBuilt', 'conditions', 'dimension', 'unit']
  if (reading?.schemaVersion !== 1 || reading.projectId !== contract.projectId ||
      reading.revision !== contract.revision ||
      !scope.every(field => text(reading[field]) && reading[field] === contract[field]) ||
      ![reading.id, reading.source, reading.author, reading.recordedAt].every(text) ||
      !Number.isFinite(reading.value) || !Number.isFinite(reading.expandedUncertainty) ||
      reading.expandedUncertainty < 0) throw TypeError('Invalid stored observation')
}

// A caller-owned node-postgres Pool supplies a dedicated connection per transaction.
async function postgresTransaction(pool, run) {
  const client = await pool.connect()
  let discard
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED')
    const value = await run(client)
    await client.query('COMMIT')
    return value
  } catch (error) {
    try { await client.query('ROLLBACK') } catch (rollbackError) { discard = rollbackError }
    throw error
  } finally {
    client.release(discard)
  }
}

export async function postgresStore(pool) {
  if (typeof pool?.connect !== 'function' || typeof pool.query !== 'function')
    throw TypeError('Expected a node-postgres Pool')
  await postgresTransaction(pool, async client => {
    // IF NOT EXISTS alone does not serialize concurrent first-time catalog inserts.
    await client.query('SELECT pg_advisory_xact_lock(4942, 1166)')
    await client.query(`CREATE TABLE IF NOT EXISTS ib_core_heads (
      k TEXT PRIMARY KEY, rev BIGINT NOT NULL, body TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ib_core_project_events (
      seq BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, project TEXT NOT NULL, body TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ib_core_project_order ON ib_core_project_events(project, seq)`)
  })
  let closed = false
  function ready() {
    if (closed) throw Error('Closed store')
  }
  return {
    async read(projectId, id) {
      ready()
      const { rows: [row] } = await pool.query('SELECT body FROM ib_core_heads WHERE k = $1', [key(projectId, id)])
      return row ? decodeManifest(row.body) : null
    },
    async events(projectId) {
      ready()
      if (typeof projectId !== 'string' || !projectId.trim()) throw TypeError('Expected project ID')
      const { rows } = await pool.query(`SELECT e.seq::text, e.body FROM ib_core_project_events AS e
        WHERE e.project = $1 ORDER BY e.seq`, [JSON.stringify(projectId)])
      return rows.map(row => {
        const sequence = Number(row.seq)
        if (!Number.isSafeInteger(sequence) || sequence < 1) throw Error('Invalid project event sequence')
        return { sequence, manifest: decodeManifest(row.body) }
      })
    },
    async write(snapshot, expected, responsibility, pair) {
      ready()
      if (responsibility !== undefined || pair !== undefined)
        throw TypeError('PostgreSQL supports project manifests only')
      const { json, projectId, id, revision } = nextManifest(snapshot, expected)
      const k = key(projectId, id)
      return postgresTransaction(pool, async client => {
        // Match SQLite's single writer: history validation, sequence assignment
        // and commit cannot interleave with another store write. Readers remain free.
        await client.query('LOCK TABLE ib_core_heads IN SHARE ROW EXCLUSIVE MODE')
        const { rows: [head] } = await client.query('SELECT rev::text, body FROM ib_core_heads WHERE k = $1', [k])
        const { rows } = await client.query('SELECT project, body FROM ib_core_project_events ORDER BY seq')
        checkHistory(k, projectId, head && { ...head, rev: Number(head.rev) }, rows)
        const result = expected === 0
          ? await client.query('INSERT INTO ib_core_heads(k, rev, body) VALUES ($1, $2, $3) ON CONFLICT (k) DO NOTHING',
            [k, revision, json])
          : await client.query('UPDATE ib_core_heads SET rev = $2, body = $3 WHERE k = $1 AND rev = $4',
            [k, revision, json, expected])
        if (result.rowCount !== 1) throw Error('Stale revision')
        const event = await client.query('INSERT INTO ib_core_project_events(project, body) VALUES ($1, $2)',
          [JSON.stringify(projectId), json])
        if (event.rowCount !== 1) throw Error('Project event not recorded')
        return revision
      })
    },
    close() { closed = true }
  }
}
