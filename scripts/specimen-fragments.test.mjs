import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Deliberately scoped to the Specimens nav and section markup, not a general HTML parser.
function checkFragments(html) {
  const nav = html.match(/<nav aria-label="Specimens">([\s\S]*?)<\/nav>/)?.[1]
  assert.ok(nav, 'Specimens navigation missing')
  const links = [...nav.matchAll(/<a\b[^>]*\bhref="#([\w-]+)"/g)].map(match => match[1])
  assert.equal(links.length, 5)
  assert.equal(new Set(links).size, links.length, 'Duplicate specimen link')
  const tags = [...html.matchAll(/<([\w-]+)\b[^>]*\sid="([^"]+)"/g)]
  for (const id of links) {
    assert.deepEqual(tags.filter(match => match[2] === id).map(match => match[1]),
      ['section'], 'Expected one section for #' + id)
  }
}

const html = readFileSync(new URL('../docs/brand-kit/index.html', import.meta.url), 'utf8')

test('specimen fragment links target unique sections in the checked-in HTML', () => {
  checkFragments(html)
})

test('missing and duplicate fragment targets both fail', () => {
  assert.throws(() => checkFragments(html.replace('id="review"', 'id="removed"')), /#review/)
  assert.throws(() => checkFragments(html.replace('id="replay"', 'id="review"')), /#review/)
})
