// node skills/stage-worksheet.mjs experiment NEW_DIRECTORY
// Stage the worksheet check only, not release metadata or additional tools.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [name, destination] = process.argv.slice(2)
if (!['experiment', 'fault-tree', 'uncertainty'].includes(name) || !destination)
  throw Error('Supply experiment, fault-tree or uncertainty and a new destination')
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const base = 'iron-bird-' + name + '/'
const helper = 'worksheet-envelope.test-support.mjs'
const method = read(base + 'method.test.mjs')
const source = "'../" + helper + "'"
if (method.split(source).length !== 2) throw Error('Expected one shared worksheet import')
const files = [
  ['SKILL.md', read(base + 'SKILL.md')],
  [helper, read(helper)],
  ['method.test.mjs', method.replace(source, "'./" + helper + "'")]
]
mkdirSync(destination, { mode: 0o700 })
for (const [file, contents] of files)
  writeFileSync(join(destination, file), contents, { flag: 'wx' })
