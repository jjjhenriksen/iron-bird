import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Record text and attributes, including hidden children and accessible names.
class Element {
  ownerDocument = { createElement: tag => new Element(tag) }
  children = []
  attributes = {}
  constructor(tag) { this.tag = tag }
  append(child) {
    this.children.push(child)
    child.remove = () => { this.children = this.children.filter(node => node !== child) }
  }
  replaceChildren() { this.children = [] }
  setAttribute(key, value) { this.attributes[key] = value }
}

test('packaged Review Board scopes synthetic reports to the presented session without replacing chat', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'board-panel-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const stage = join(dir, 'plugin')
  execFileSync(process.execPath, [join(import.meta.dirname, 'build.mjs'), stage])
  const read = path => readFileSync(join(stage, path), 'utf8')
  const { id, controlUi } = JSON.parse(read('openclaw.plugin.json'))
  assert.match(read(controlUi.styles[0]), /\.ib-review-board:focus-visible/)
  const { default: plugin } = await import(pathToFileURL(join(stage, controlUi.entry)))
  assert.equal(plugin.id, id)
  const panels = new Set()
  const deactivate = plugin.activate({ ui: { registerPanel(panel) {
    panels.add(panel)
    return () => panels.delete(panel)
  } } })
  assert.equal(panels.size, 1)
  const [panel] = panels
  assert.equal(panel.label, 'Review Board')
  const container = new Element('div')
  const chat = new Element('textarea')
  container.append(chat)
  const controller = new AbortController()
  const context = (name, agentId = 'demo') => ({
    signal: controller.signal, presented: true, props: { agentId, sessionKey: 'agent:demo:' + name }
  })
  const view = panel.mount(container, context('sealed'))
  const root = container.children[1]
  const snapshot = () => JSON.stringify(root)
  function sealed() {
    assert.deepEqual(root.children.map(node => node.textContent),
      ['Synthetic example · Read only', 'Review Board', '2 of 2 reports sealed'])
    assert.doesNotMatch(snapshot(), /finding|dissent|reading|10\.02|bore|tolerance|CR-002/i)
  }
  sealed()
  root.setAttribute('aria-label', 'Finding: repeat reading')
  assert.throws(sealed, assert.AssertionError)
  root.setAttribute('aria-label', 'Review Board')
  view.update(context('revealed'))
  assert.deepEqual(root.children.filter(node => node.tag === 'section').map(node =>
    node.children[0].textContent), ['Finding', 'Dissent'])
  assert.match(snapshot(), /10\.02.*crosses the limit.*Not run/)
  view.update(context('sealed'))
  sealed()
  for (const other of [context('other'), context('revealed', 'other')]) {
    view.update(other)
    assert.match(snapshot(), /No example/)
    assert.doesNotMatch(snapshot(), /reading|sealed|CR-002/)
  }
  view.update({ ...context('revealed'), presented: false })
  assert.equal(root.children.length, 0)
  controller.abort()
  assert.deepEqual(container.children, [chat])
  view.update(context('revealed'))
  view.dispose()
  const second = panel.mount(container, { ...context('sealed'), signal: new AbortController().signal })
  second.dispose()
  assert.deepEqual(container.children, [chat])
  deactivate()
  assert.equal(panels.size, 0)
})
