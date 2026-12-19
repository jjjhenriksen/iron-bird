import { createHash } from 'node:crypto'
import { loadTemplates } from '../../templates/specialists/kit.mjs'
import { appendFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const target = process.argv[2]
if (!target) throw new Error('Supply a new staging directory')
mkdirSync(target)
mkdirSync(join(target, 'checkride'))
for (const file of ['index.mjs', 'package.json', 'openclaw.plugin.json', 'README.md']) {
  copyFileSync(join(import.meta.dirname, file), join(target, file))
}
for (const file of ['index.mjs', 'policy.mjs']) {
  copyFileSync(join(import.meta.dirname, '../../packages/checkride', file), join(target, 'checkride', file))
}

mkdirSync(join(target, 'integration'))
for (const file of ['reviewer.mjs', 'peer-controls.mjs']) {
  copyFileSync(join(import.meta.dirname, '../../integration', file), join(target, 'integration', file))
}

// Keep the standalone entry independent of the source workspace. The kit
// checks every file against its pinned digest before we serialize it.
const catalog = JSON.stringify(loadTemplates())
const pin = createHash('sha256').update(catalog).digest('hex')
appendFileSync(join(target, 'index.mjs'),
  '\nconst catalog = ' + JSON.stringify(catalog) + '\nconst catalogPin = ' + JSON.stringify(pin) + '\n')
