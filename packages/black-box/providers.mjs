import { DatabaseSync } from 'node:sqlite'

function capabilities(durable) {
  return Object.freeze({ durable, appendOnly: true, atomicBatch: true, orderedReplay: true })
}

function checkLength(actual, expected) {
  if (actual !== expected) throw new Error('Concurrent append; reload and retry')
}

export function memoryProvider() {
  const logs = new Map()
  return {
    capabilities: capabilities(false),
    read(project) { return [...(logs.get(project) ?? [])] },
    commit(project, expected, rows) {
      const old = this.read(project)
      checkLength(old.length, expected)
      logs.set(project, old.concat(rows))
    },
    close() { logs.clear() },
  }
}

export function sqliteProvider(path = 'black-box.sqlite') {
  const db = new DatabaseSync(path)
  db.exec(`
    CREATE TABLE IF NOT EXISTS black_box (
      seq INTEGER PRIMARY KEY, project TEXT NOT NULL, event_id TEXT NOT NULL,
      body TEXT NOT NULL, UNIQUE(project, event_id)
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS black_box_update BEFORE UPDATE ON black_box
      BEGIN SELECT RAISE(ABORT, 'append only'); END;
    CREATE TRIGGER IF NOT EXISTS black_box_delete BEFORE DELETE ON black_box
      BEGIN SELECT RAISE(ABORT, 'append only'); END;
  `)
  const select = db.prepare('SELECT body FROM black_box WHERE project=? ORDER BY seq')
  const count = db.prepare('SELECT count(*) AS n FROM black_box WHERE project=?')
  const insert = db.prepare('INSERT INTO black_box(project,event_id,body) VALUES (?,?,?)')
  return {
    capabilities: capabilities(path !== ':memory:' && path !== ''),
    read(project) { return select.all(project).map(row => row.body) },
    commit(project, expected, rows) {
      db.exec('BEGIN IMMEDIATE')
      try {
        checkLength(count.get(project).n, expected)
        for (const row of rows) insert.run(project, JSON.parse(row).id, row)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    close() { db.close() },
  }
}
