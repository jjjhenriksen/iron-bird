import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'

const output = process.argv[2]
if (!output) throw Error('Supply a new output directory')
mkdirSync(output)
function include(source, target) {
  const file = join(output, target)
  mkdirSync(dirname(file), { recursive: true })
  copyFileSync(new URL(source, import.meta.url), file)
}
for (const file of ['package.json', 'openclaw.plugin.json', 'README.md']) include(file, file)
include('index.mjs', 'dist/index.mjs')
for (const file of ['intelligence/paired-disagreement.mjs', 'packages/black-box/paired.mjs',
  'packages/black-box/overlap.mjs', 'packages/black-box/accuracy.mjs']) {
  include('../../' + file, 'dist/' + file)
}
