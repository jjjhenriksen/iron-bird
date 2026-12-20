import { DatabaseSync } from 'node:sqlite'
import { decodeManifest, encodeManifest } from './index.mjs'

function key(projectId, id) {
  if (![projectId, id].every(x => typeof x === 'string' && x.trim()))
    throw TypeError('Expected project and snapshot IDs')
  return JSON.stringify([projectId, id])
}

function adapter(get, commit, dispose, events) {
  let closed = false
  function ready() {
    if (closed) throw Error('Closed store')
  }
  return {
    ...(events && {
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
    write(snapshot, expected) {
      ready()
      const json = encodeManifest(snapshot)
      const { projectId, id, revision } = decodeManifest(json)
      if (!Number.isSafeInteger(expected) || expected < 0 ||
          !Number.isSafeInteger(revision) || revision !== expected + 1)
        throw TypeError('Expected next numeric revision')
      if (!commit(key(projectId, id), expected, revision, json, projectId))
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

export function sqliteStore(file) {
  const db = new DatabaseSync(file)
  try {
    db.exec('CREATE TABLE IF NOT EXISTS ib_heads (k TEXT PRIMARY KEY, rev INTEGER NOT NULL, body TEXT NOT NULL) STRICT')
    db.exec(`CREATE TABLE IF NOT EXISTS ib_project_events (
      seq INTEGER PRIMARY KEY, project TEXT NOT NULL, body TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS ib_project_order ON ib_project_events(project, seq)`)
    const append = db.prepare('INSERT INTO ib_project_events(project, body) VALUES (?, ?)')
    const history = db.prepare('SELECT seq, body FROM ib_project_events WHERE project = ? ORDER BY seq')
    const get = db.prepare('SELECT body FROM ib_heads WHERE k = ?')
    const create = db.prepare('INSERT INTO ib_heads VALUES (?, ?, ?) ON CONFLICT(k) DO NOTHING')
    const update = db.prepare('UPDATE ib_heads SET rev = ?, body = ? WHERE k = ? AND rev = ?')
    function commit(k, expected, revision, json, projectId) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = expected === 0 ? create.run(k, revision, json) : update.run(revision, json, k, expected)
        if (result.changes === 1 && append.run(JSON.stringify(projectId), json).changes !== 1)
          throw Error('Project event not recorded')
        db.exec('COMMIT')
        return result.changes === 1
      } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK')
        throw error
      }
    }
    return adapter(k => get.get(k)?.body, commit, () => db.close(),
      project => history.all(project).map(({ seq, body }) => ({
        sequence: seq, manifest: decodeManifest(body)
      })))
  } catch (error) {
    db.close()
    throw error
  }
}
