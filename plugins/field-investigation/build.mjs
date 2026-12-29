import { mkdirSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'

// Preserve relative imports inside the standalone package.
const output = process.argv[2]
if (!output) throw Error('Supply a new output directory')
mkdirSync(output)
function stage(source, target, files) {
  const directory = join(output, target)
  mkdirSync(directory, { recursive: true })
  for (const file of files)
    copyFileSync(new URL(source + file, import.meta.url), join(directory, file))
}
stage('./', '.', ['package.json', 'openclaw.plugin.json', 'README.md'])
stage('./', 'dist/plugins/field-investigation', ['index.mjs', 'baseline.mjs', 'effectiveness.mjs'])
stage('../../integration/', 'dist/integration', ['cause-sheet.mjs'])
stage('../../packages/core/', 'dist/packages/core', [
  'index', 'support', 'design-fork', 'incident', 'installations', 'configuration-diff', 'quarantine',
  'inspection-plan', 'verification-matrix', 'effectiveness'
].map(name => name + '.mjs'))
