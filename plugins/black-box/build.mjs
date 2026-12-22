import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

// Stage a new directory, never overlay an existing installation.
const target = process.argv[2]
if (!target) throw new Error('Supply a new output directory')
mkdirSync(target)
mkdirSync(join(target, 'history'))
for (const file of ['index.mjs', 'package.json', 'openclaw.plugin.json', 'README.md']) {
  copyFileSync(join(import.meta.dirname, file), join(target, file))
}
for (const file of ['index.mjs', 'providers.mjs', 'promotion.mjs', 'archive-compare.mjs']) {
  copyFileSync(join(import.meta.dirname, '../../packages/black-box', file), join(target, 'history', file))
}
