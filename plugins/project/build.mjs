// Build into a new directory only. The runtime never needs the source tree.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const output = process.argv[2]
if (!output) throw new Error('Supply a new output directory')
mkdirSync(output)
mkdirSync(join(output, 'dist'))
for (const file of ['package.json', 'openclaw.plugin.json', 'README.md']) {
  copyFileSync(new URL(file, import.meta.url), join(output, file))
}
copyFileSync(new URL('index.mjs', import.meta.url), join(output, 'dist/index.mjs'))
copyFileSync(new URL('../../packages/core/index.mjs', import.meta.url), join(output, 'dist/core.mjs'))
const storage = readFileSync(new URL('../../packages/core/storage.mjs', import.meta.url), 'utf8')
writeFileSync(join(output, 'dist/storage.mjs'), storage.replace("'./index.mjs'", "'./core.mjs'"))
copyFileSync(new URL('inspection-entry.mjs', import.meta.url), join(output, 'dist/inspection-entry.mjs'))
const binding = readFileSync(new URL('../../integration/inspection-binding.mjs', import.meta.url), 'utf8')
writeFileSync(join(output, 'dist/inspection-binding.mjs'),
  binding.replace("'../packages/proof/inspection.mjs'", "'./inspection.mjs'"))
for (const file of ['inspection.mjs', 'records.mjs']) {
  copyFileSync(new URL('../../packages/proof/' + file, import.meta.url), join(output, 'dist', file))
}
const presets = new URL('../../templates/projects/', import.meta.url)
copyFileSync(new URL('index.mjs', presets), join(output, 'dist/compose.mjs'))
for (const name of ['civil', 'education', 'lifecycle']) {
  copyFileSync(new URL(name + '.json', presets), join(output, 'dist', name + '.json'))
}

const ui = join(output, 'dist/control-ui')
mkdirSync(ui)
copyFileSync(new URL('panel.js', import.meta.url), join(ui, 'panel.js'))
const asset = file => readFileSync(new URL('../../ui-kit/assets/' + file, import.meta.url))
const css = readFileSync(new URL('../../ui-kit/controls.css', import.meta.url), 'utf8')
  .replace(/url\(assets\/([\w.-]+)\)/g, (_, file) =>
    'url(data:font/' + file.split('.').pop() + ';base64,' + asset(file).toString('base64') + ')')
  .replaceAll('.ib-kit', '.ib-project').replaceAll('IBConcrete', 'IBProjectConcrete').replaceAll('IBRedline', 'IBProjectRedline')
writeFileSync(join(ui, 'panel.css'), css + `
.ib-project .ib-header { display:flex; align-items:center; gap:.5rem; flex-wrap:wrap }
.ib-project .ib-header::after { content:""; flex:0 0 4rem; height:4rem; margin-inline-start:auto; background:center/contain no-repeat url(data:image/webp;base64,${readFileSync(new URL('project.webp', import.meta.url)).toString('base64')}) }
.ib-project .ib-header h2 { flex:1 1 8rem; min-width:0 }
.ib-project .ib-header::before { content:""; flex:0 0 3rem; height:2rem; background:center/contain no-repeat url(data:image/svg+xml;base64,${asset('mark.svg').toString('base64')}) }
.ib-project input { display:block; width:100%; min-height:44px; font:inherit; margin-block:.75rem }
.ib-project input::file-selector-button { min-height:44px; font:inherit; background:#ffcf66; color:#173640; border:2px solid #143640 }
.ib-project dd { margin:0 0 .6rem; white-space:pre-wrap }
.ib-project dt { font-weight:bold }
.ib-project [role=status] { border-inline-start:5px solid #751e2c; padding:.75rem; background:#fff; white-space:pre-line }
.ib-project h2 { margin:0; font:700 1.4rem IBProjectConcrete,serif; color:#fff7df }
`)
copyFileSync(new URL('../../ui-kit/assets/OFL.txt', import.meta.url), join(output, 'OFL.txt'))
