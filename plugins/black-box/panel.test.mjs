import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

function element(tag) {
  return {
    tag, children: [], textContent: '', ownerDocument: { createElement: element },
    get firstChild() { return this.children[0] },
    setAttribute(key, value) { this[key] = value },
    append(child) {
      this.children.push(child)
      child.remove = () => { this.children = this.children.filter(node => node !== child) }
    },
    replaceChildren() { this.children = [] },
    get text() { return [this.textContent, ...this.children.map(node => node.text)].join(' ') }
  }
}

test('staged Black Box panel keeps the amendment and missing citation visible within a session', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'ib-panel-'))
  const out = join(dir.path, 'plugin')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), out])
  const manifest = JSON.parse(readFileSync(join(out, 'openclaw.plugin.json'), 'utf8'))
  const { entry, styles } = manifest.controlUi
  assert.match(readFileSync(join(out, styles[0]), 'utf8'), /summary:focus-visible/)
  const { default: plugin } = await import(pathToFileURL(join(out, entry)))
  assert.equal(plugin.id, manifest.id)
  const panels = []
  const unregister = plugin.activate({ ui: { registerPanel(panel) {
    panels.push(panel)
    return () => panels.pop()
  } } })
  assert.equal(panels.length, 1)
  const container = element('aside')
  const controller = new AbortController()
  const context = (sessionKey, agentId = 'one') => ({
    props: { sessionKey, agentId }, signal: controller.signal, presented: true
  })
  const view = panels[0].mount(container, context('private-A'))
  assert.match(container.text, /SYNTHETIC REPLAY.*10\.03.*Amendment · changed E1.*10\.08.*On hold.*Cited: E2.*Missing evidence: E3/)
  assert.doesNotMatch(container.text, /private-A/)
  const details = () => container.firstChild.children.find(node => node.tag === 'details')
  details().open = true
  view.update(context('private-A'))
  assert.ok(details().open)
  view.update(context('private-B'))
  assert.ok(!details().open)
  details().open = true
  view.update(context('private-B', 'two'))
  assert.ok(!details().open)
  view.update(context(''))
  assert.match(container.text, /unavailable/)
  assert.doesNotMatch(container.text, /10\.03|E2/)
  controller.abort()
  view.update(context('private-A'))
  assert.equal(container.children.length, 0)
  view.dispose()
  unregister()
  assert.equal(panels.length, 0)
})
