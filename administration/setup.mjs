import { accessSync, constants, lstatSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

// Inspect only. Opening a SQLite connection here would itself create a file.
export function previewSetup(directory) {
  const blocked = reason => ({ state: { synthetic: true, status: 'blocked', reason } })
  if (typeof directory !== 'string' || !isAbsolute(directory) || directory.includes('\0'))
    return blocked('Choose an absolute folder path.')
  try {
    const root = realpathSync(directory)
    if (!lstatSync(root).isDirectory()) return blocked('Choose a folder, not a file.')
    accessSync(root, constants.W_OK | constants.X_OK)
    const file = join(root, 'iron-bird.sqlite')
    for (const suffix of ['', '-journal', '-wal', '-shm']) {
      if (lstatSync(file + suffix, { throwIfNoEntry: false }))
        return blocked('Database or recovery files already exist. Choose a fresh folder.')
    }
    let cancelled = false
    return {
      get state() {
        return cancelled ? { synthetic: true, status: 'cancelled' } :
          { synthetic: true, status: 'preview', storage: 'sqlite', file }
      },
      cancel() { cancelled = true }
    }
  } catch {
    return blocked('Choose an existing folder with write and search access.')
  }
}
