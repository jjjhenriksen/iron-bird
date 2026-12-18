import { createHash } from 'node:crypto'
import { lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeManifest } from '../packages/core/index.mjs'
import { migrateSnapshot } from '../packages/core/migrate.mjs'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function read(file) {
  if (!lstatSync(file).isFile()) throw TypeError('Expected regular snapshot')
  return readFileSync(file)
}

// Simulate a failed post-upgrade compatibility check on a disposable copy.
export function rehearseUpgrade(saved, backup) {
  const source = lstatSync(saved)
  const copy = lstatSync(backup)
  if (source.dev === copy.dev && source.ino === copy.ino) throw Error('Expected separate backup')
  const original = read(saved)
  const expected = digest(original)
  const acceptsLegacy = bytes => JSON.parse(bytes.toString()).schemaVersion === 0
  if (!acceptsLegacy(original)) throw Error('Expected schema 0')
  const dir = mkdtempSync(join(tmpdir(), 'upgrade-'))
  try {
    const project = join(dir, 'project.json')
    const staged = join(dir, 'restore.json')
    const options = { mode: 0o600, flag: 'wx', flush: true }
    writeFileSync(project, original, options)
    migrateSnapshot(project)
    const upgraded = decodeManifest(read(project).toString())
    if (upgraded.schemaVersion !== 1) throw Error('Upgrade not committed')

    // A legacy-only consumer refuses the committed version.
    const compatible = acceptsLegacy(read(project))
    if (compatible) throw Error('Expected a failed compatibility check')
    const recovery = read(backup)
    if (digest(recovery) !== expected) throw Error('Backup mismatch')
    writeFileSync(staged, recovery, options)
    if (digest(read(staged)) !== expected) throw Error('Staged recovery mismatch')
    renameSync(staged, project)
    const restored = read(project)
    const actual = digest(restored)
    if (!acceptsLegacy(restored) || actual !== expected) throw Error('Restored project mismatch')
    return { synthetic: true, upgraded: upgraded.schemaVersion, compatible,
      restored: JSON.parse(restored.toString()).schemaVersion, expected, actual }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
