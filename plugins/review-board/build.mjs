import { createHash } from 'node:crypto'
import { loadBoardBriefs } from './board-briefs.mjs'
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const target = process.argv[2]
if (process.argv.length > 4 || (process.argv.length === 4 && process.argv[3] !== '--qualification'))
  throw Error('Unknown review board build profile')
const qualification = process.argv[3] === '--qualification'
if (!target || target.startsWith('-')) throw new Error('Supply a new staging directory')
mkdirSync(target)
mkdirSync(join(target, 'checkride'))
for (const file of ['package.json', 'openclaw.plugin.json', 'README.md']) {
  copyFileSync(join(import.meta.dirname, file), join(target, file))
}
for (const file of ['index.mjs', 'policy.mjs']) {
  copyFileSync(join(import.meta.dirname, '../../packages/checkride', file), join(target, 'checkride', file))
}

mkdirSync(join(target, 'integration'))
// Keep the standalone runtime inventory stable. Statically link the small
// connection and journal modules into the entry; never evaluate runtime input.
const load = path => readFileSync(join(import.meta.dirname, path), 'utf8')
function internal(path, imports) {
  let source = load(path)
  for (const line of imports) {
    if (!source.split('\n').includes(line)) throw Error('Review import in ' + path)
    source = source.replace(line + '\n', '')
  }
  if (/^(import |export \{)/m.test(source)) throw Error('Unexpected dependency in ' + path)
  return source.replace(/^export (?=(async )?function )/gm, '')
}
const entry = load('index.mjs').replace("import { registerConnected } from './connected.mjs'", [
  "import { DatabaseSync } from 'node:sqlite'",
  "import { createRequire } from 'node:module'",
  "import { createPublicKey, randomBytes, verify } from 'node:crypto'",
  "import { closeSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'",
  "import { isAbsolute, join } from 'node:path'",
  "import { checkPeerControls } from './integration/peer-controls.mjs'"
].join('\n'))
const providers = internal('../../packages/black-box/providers.mjs', [
  "import { DatabaseSync } from 'node:sqlite'"
])
const box = internal('../../packages/black-box/index.mjs', [
  "import { isDeepStrictEqual } from 'node:util'",
  "import { sqliteProvider } from './providers.mjs'",
  "export { memoryProvider, sqliteProvider } from './providers.mjs'",
  "export { eligibleForPromotion } from './promotion.mjs'"
])
const leases = internal('../../integration/finding-leases.mjs', [
  "import { createHash, randomUUID } from 'node:crypto'",
  "import { checkPeerControls } from './peer-controls.mjs'"
])
const backend = internal('../../integration/review-backend.mjs', [
  "import { createHash } from 'node:crypto'"
])
const custody = internal('../../integration/instance-custody.mjs', [
  "import { createHash } from 'node:crypto'"
])
const store = internal('../../integration/seat-store.mjs', [
  "import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'",
  "import { readFileSync } from 'node:fs'"
]).replace("readFileSync(new URL('./seat-store.py', import.meta.url), 'utf8')",
  () => JSON.stringify(load('../../integration/seat-store.py')))
const isolated = internal('../../integration/isolated-review.mjs', [
  "import { createHash } from 'node:crypto'",
  "import { isDeepStrictEqual } from 'node:util'"
])
const attempts = internal('../../integration/active-flight.mjs', [
  "import { isolatedReview } from './isolated-review.mjs'",
  "import { createHash } from 'node:crypto'",
  "import { isDeepStrictEqual } from 'node:util'"
])
const host = internal('../../integration/review-host.mjs', [
  "import { activeFlight } from './active-flight.mjs'",
  "import { createHash, randomUUID } from 'node:crypto'",
  "import { lstatSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'",
  "import { isAbsolute, join } from 'node:path'",
  "import { registerReviewBackend } from './review-backend.mjs'",
  "import { instanceCustody } from './instance-custody.mjs'",
  "import { createSeatStore } from './seat-store.mjs'"
])
const direction = internal('../../integration/flight-direction.mjs', [
  "import { randomUUID } from 'node:crypto'",
  "import { isDeepStrictEqual } from 'node:util'"
])
const connected = internal('connected.mjs', [
  "import { registerFlightDirection, armFlightDirection } from '../../integration/flight-direction.mjs'",
  "import { createRequire } from 'node:module'",
  "import { registerReviewHost } from '../../integration/review-host.mjs'",
  "import { createHash } from 'node:crypto'",
  "import { closeSync, lstatSync, mkdirSync, openSync } from 'node:fs'",
  "import { isAbsolute, join } from 'node:path'",
  "import { openBlackBox } from '../../packages/black-box/index.mjs'",
  "import { qualifyFindings } from '../../integration/finding-leases.mjs'"
])
writeFileSync(join(target, 'index.mjs'), [
  'const qualificationBuild = '+qualification, entry, 'const registerConnected = (() => {',
  'const registerReviewHost = (() => {', backend, custody,
  'const createSeatStore = (() => {', store, 'return createSeatStore })()',
  'const activeFlight = (() => {',
  'const isolatedReview = (() => {', isolated, 'return isolatedReview })()', attempts, 'return activeFlight })()',
  host, 'return registerReviewHost })()',
  'const {registerFlightDirection,armFlightDirection} = (() => {', direction,
  'return {registerFlightDirection,armFlightDirection} })()',
  'const openBlackBox = (() => {', providers, box, 'return openBlackBox })()',
  'const { qualifyFindings } = (() => {', leases,
  'return { qualifyFindings } })()', connected, 'return registerConnected })()'
].join('\n'))
for (const file of ['reviewer.mjs', 'peer-controls.mjs']) {
  copyFileSync(join(import.meta.dirname, '../../integration', file), join(target, 'integration', file))
}

// Keep the standalone entry independent of the source workspace. The kit
// checks every file against its pinned digest before we serialize it.
const catalog = JSON.stringify(loadBoardBriefs())
const pin = createHash('sha256').update(catalog).digest('hex')
appendFileSync(join(target, 'index.mjs'),
  '\nconst catalog = ' + JSON.stringify(catalog) + '\nconst catalogPin = ' + JSON.stringify(pin) + '\n')

const ui = join(target, 'dist/control-ui')
mkdirSync(ui, { recursive: true })
copyFileSync(join(import.meta.dirname, 'panel.js'), join(ui, 'panel.js'))
const assets = new URL('../../ui-kit/assets/', import.meta.url)
const asset = name => readFileSync(new URL(name, assets)).toString('base64')
const css = readFileSync(new URL('../../ui-kit/controls.css', import.meta.url), 'utf8')
  .replace(/url\(assets\/([\w.-]+)\)/g, (_, name) =>
    'url(data:font/' + name.split('.').pop() + ';base64,' + asset(name) + ')')
  .replaceAll('.ib-kit', '.ib-review-board').replaceAll('IBConcrete', 'IBBoardConcrete').replaceAll('IBRedline', 'IBBoardRedline')
writeFileSync(join(ui, 'panel.css'), css + `
.ib-review-board [role=status] { white-space:pre-line; overflow-wrap:anywhere }
.ib-review-board h2 { margin:0; font:700 1.4rem IBBoardConcrete,serif; color:#fff7df }
.ib-review-board .ib-header { display:flex; align-items:center; flex-wrap:wrap; gap:.75rem }
.ib-review-board .ib-header::before { content:""; width:3rem; height:2rem; background:center/contain no-repeat url(data:image/svg+xml;base64,${asset('mark.svg')}) }
.ib-review-board:focus-visible { outline:3px solid #751e2c; outline-offset:2px }
`)
copyFileSync(new URL('OFL.txt', assets), join(target, 'OFL.txt'))
