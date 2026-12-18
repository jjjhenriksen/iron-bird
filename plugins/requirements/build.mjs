import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const output = process.argv[2]
if (!output) throw Error('Supply a new output directory')
mkdirSync(output)
mkdirSync(join(output, 'dist'))
mkdirSync(join(output, 'dist/core'))
for (const file of ['package.json', 'openclaw.plugin.json', 'README.md'])
  copyFileSync(new URL(file, import.meta.url), join(output, file))
copyFileSync(new URL('index.mjs', import.meta.url), join(output, 'dist/index.mjs'))
for (const file of ['index.mjs', 'interview-requirement.mjs', 'verification-matrix.mjs'])
  copyFileSync(new URL('../../packages/core/' + file, import.meta.url), join(output, 'dist/core', file))
