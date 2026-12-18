import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

// Stage a new directory, never overlay an existing installation.
const target = process.argv[2]
if (!target) throw new Error('Supply a new output directory')
mkdirSync(target)
mkdirSync(join(target, 'history'))
const ui = join(target, 'dist', 'control-ui')
mkdirSync(ui, { recursive: true })
copyFileSync(join(import.meta.dirname, 'panel.js'), join(ui, 'index.js'))
copyFileSync(join(import.meta.dirname, 'panel.css'), join(ui, 'panel.css'))
for (const file of ['index.mjs', 'package.json', 'openclaw.plugin.json', 'README.md']) {
  copyFileSync(join(import.meta.dirname, file), join(target, file))
}
for (const file of ['index.mjs', 'providers.mjs', 'promotion.mjs']) {
  copyFileSync(join(import.meta.dirname, '../../packages/black-box', file), join(target, 'history', file))
}
