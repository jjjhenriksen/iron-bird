import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const output = process.argv[2]
if (!output) throw Error('Supply a new output directory')
mkdirSync(output)
mkdirSync(join(output, 'core'))
for (const file of ['package.json', 'openclaw.plugin.json', 'index.mjs', 'README.md'])
  copyFileSync(new URL(file, import.meta.url), join(output, file))
for (const file of ['index.mjs', 'hazard-trace.mjs'])
  copyFileSync(new URL('../../packages/core/' + file, import.meta.url), join(output, 'core', file))
