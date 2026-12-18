import { DatabaseSync } from 'node:sqlite'
import { decodeManifest, encodeManifest } from './index.mjs'

function key(projectId, id) {
  if (![projectId, id].every(x => typeof x === 'string' && x.trim()))
    throw TypeError('Expected project and snapshot IDs')
  return JSON.stringify([projectId, id])
}

function adapter(get, commit, dispose) {
  let closed = false
  function ready() {
    if (closed) throw Error('Closed store')
  }
  return {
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
      if (!commit(key(projectId, id), expected, revision, json))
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
    const get = db.prepare('SELECT body FROM ib_heads WHERE k = ?')
    const create = db.prepare('INSERT INTO ib_heads VALUES (?, ?, ?) ON CONFLICT(k) DO NOTHING')
    const update = db.prepare('UPDATE ib_heads SET rev = ?, body = ? WHERE k = ? AND rev = ?')
    return adapter(k => get.get(k)?.body, (k, expected, revision, json) => {
      const result = expected === 0 ? create.run(k, revision, json) : update.run(revision, json, k, expected)
      return result.changes === 1
    }, () => db.close())
  } catch (error) {
    db.close()
    throw error
  }
}
