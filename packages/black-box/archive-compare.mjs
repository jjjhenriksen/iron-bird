import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import { memoryProvider, openBlackBox } from './index.mjs'

// Capture and retain this pin after selecting the original archive, not
// from replay input or from the candidate at comparison time. The host must
// control the path and prevent concurrent renames/replacements during reads;
// filesystem identity is not cryptographic custody or an immutable snapshot.
export function pinArchiveFile(path) {
  if (typeof path !== 'string' || !isAbsolute(path)) return null
  try {
    const stat = statSync(path, { bigint: true })
    return stat.isFile() && stat.ino > 0n
      ? { dev: stat.dev.toString(), ino: stat.ino.toString(), birthtimeNs: stat.birthtimeNs.toString() }
      : null
  } catch {
    return null
  }
}

// Like Project's rollback-journal reader, inspect raw bytes in a fresh
// process before SQLite can attach WAL sidecars. The host must also exclude
// concurrent journal-mode changes between this check and the SQLite open.
export function rollbackFile(path) {
  if (process.permission) return false
  return execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { openSync, readFileSync, readSync, fstatSync, closeSync } from 'node:fs'
    const fd = openSync(readFileSync(0, 'utf8'), 'r')
    try {
      const header = Buffer.alloc(20)
      if (fstatSync(fd).isFile() && readSync(fd, header, 0, 20, 0) === 20 &&
          header.subarray(0, 16).equals(Buffer.from('53514c69746520666f726d6174203300', 'hex')) &&
          header[18] === 1 && header[19] === 1) process.stdout.write('rollback')
    } finally { closeSync(fd) }
  `], { input: path, env: {}, encoding: 'utf8', timeout: 2000,
    maxBuffer: 1024, stdio: ['pipe', 'pipe', 'ignore'] }) === 'rollback'
}

// Only the host chooses the saved file and project. A match says nothing
// about who saved it or whether all planned steps have happened.
export function compareArchive(host, request) {
  const blocked = { match: false }
  try {
    const { path, projectId, fileIdentity } = host
    if (typeof path !== 'string' || !path.trim() || path === ':memory:' ||
        typeof projectId !== 'string' || !projectId.trim() ||
        !Object.hasOwn(request, 'projectId') || !Object.hasOwn(request, 'events') ||
        Reflect.ownKeys(request).length !== 2 || request.projectId !== projectId) return blocked
    const { events } = request
    if (!Array.isArray(events) || !events.length) return blocked

    const observed = pinArchiveFile(path)
    if (!observed || !isDeepStrictEqual(observed, fileIdentity) || !rollbackFile(path)) return blocked

    // One statement reads the whole project in append order. Do not open
    // the writable provider: it creates missing files and tables.
    const db = new DatabaseSync(path, { readOnly: true })
    let rows
    try {
      rows = db.prepare('SELECT event_id, body FROM black_box WHERE project = ? ORDER BY seq')
        .all(projectId)
    } finally {
      db.close()
    }
    if (!isDeepStrictEqual(pinArchiveFile(path), fileIdentity) || rows.length !== events.length) return blocked
    const saved = rows.map(row => JSON.parse(row.body))
    if (saved.some((event, i) => event.projectId !== projectId || event.id !== rows[i].event_id) ||
        !isDeepStrictEqual(saved, events)) return blocked

    // Even identical lists can contain duplicate IDs or broken links.
    const box = openBlackBox({ provider: memoryProvider() })
    try {
      box.importJSON(JSON.stringify(saved))
      if (!isDeepStrictEqual(box.replay(projectId), saved)) return blocked
    } finally {
      box.close()
    }
    return { match: true, dissent: saved.filter(event => event.type === 'dissent') }
  } catch {
    return blocked
  }
}
