import { lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { decodeManifest, encodeManifest, upgradeSnapshot } from './index.mjs'

// Single writer, trusted local directory. Rename is the only commit point.
export function migrateSnapshot(file, beforeCommit = () => {}) {
  const target = resolve(file)
  if (!lstatSync(target).isFile()) throw TypeError('Expected regular snapshot')
  const original = readFileSync(target)
  const json = new TextDecoder('utf-8', { fatal: true }).decode(original)
  const next = upgradeSnapshot(json)
  if (JSON.parse(json).schemaVersion === 1) return next
  const dir = mkdtempSync(join(dirname(target), '.migration-'))
  try {
    const staged = join(dir, 'snapshot')
    writeFileSync(staged, encodeManifest(next), { mode: 0o600, flush: true })
    const checked = decodeManifest(readFileSync(staged, 'utf8'))
    beforeCommit()
    if (!readFileSync(target).equals(original)) throw Error('Snapshot changed')
    renameSync(staged, target)
    return checked
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
