// Build into a new directory only. The runtime never needs the source tree.
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const output = process.argv[2]
if (!output) throw new Error('Supply a new output directory')
mkdirSync(output)
mkdirSync(join(output, 'dist'))
for (const file of ['package.json', 'openclaw.plugin.json', 'README.md']) {
  copyFileSync(new URL(file, import.meta.url), join(output, file))
}
copyFileSync(new URL('index.mjs', import.meta.url), join(output, 'dist/index.mjs'))
copyFileSync(new URL('checker.mjs', import.meta.url), join(output, 'dist/checker.mjs'))
copyFileSync(new URL('smt.mjs', import.meta.url), join(output, 'dist/smt.mjs'))
for (const file of ['Guard.lean', 'lean.mjs'])
  copyFileSync(new URL(file, import.meta.url), join(output, 'dist', file))
