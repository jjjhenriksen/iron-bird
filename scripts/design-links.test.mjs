import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

const labels = ['Brand kit and assets', 'UI specimens', 'Proposed README treatment']

function checkNavigation(markdown, isFile) {
  const navigation = markdown.split(/^## /m, 1)[0]
  const links = [...navigation.matchAll(/^\[([^\]\n]+)\]\(([^)\n]+)\)(?: ·)?\r?$/gm)]
  for (const label of labels) {
    const matches = links.filter(([, text]) => text === label)
    assert.equal(matches.length, 1, 'Expected one DESIGN.md navigation link: ' + label)
    const target = matches[0][2]
    assert.match(target, /^docs\/brand-kit\/[\w.-]+\.(?:md|html)$/)
    assert.ok(isFile(target), 'Missing DESIGN.md navigation target: ' + target)
  }
}

test('DESIGN brand-kit navigation points to local files', () => {
  const root = join(import.meta.dirname, '..')
  checkNavigation(readFileSync(join(root, 'DESIGN.md'), 'utf8'),
    target => statSync(join(root, target), { throwIfNoEntry: false })?.isFile())
})

test('a missing navigation target fails with its path', () => {
  const paths = ['docs/brand-kit/README.md', 'docs/brand-kit/index.html', 'docs/brand-kit/missing.md']
  const synthetic = labels.map((label, i) => '[' + label + '](' + paths[i] + ')').join('\n')
  assert.throws(() => checkNavigation(synthetic, path => paths.slice(0, 2).includes(path)),
    { message: 'Missing DESIGN.md navigation target: docs/brand-kit/missing.md' })
})
