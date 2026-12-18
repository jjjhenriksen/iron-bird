// Fixed teaching examples, checked against inspectionDemo in the package test.
// No access to chat, tool history, or the Gateway.
function mount(container, initial) {
  const doc = container.ownerDocument
  function add(parent, tag, text) {
    const node = doc.createElement(tag)
    node.textContent = text
    parent.append(node)
    return node
  }
  let root, session, summary
  let disposed = false
  function update({ props }) {
    if (disposed) return
    const key = props?.sessionKey
    if (root && key === session) return
    session = key
    root?.remove()
    summary = undefined
    root = add(container, 'section', '')
    root.className = 'ib-proof'
    root.setAttribute('aria-label', 'Proof inspection examples')
    if (typeof key !== 'string' || !key.trim()) {
      add(root, 'p', 'Select a session to inspect synthetic evidence.')
      return
    }
    add(root, 'header', 'Proof · Synthetic examples')
    add(root, 'h2', 'Bore diameter')
    add(root, 'p', 'CR-002 · Read only · Not live evidence')
    const first = add(root, 'article', '')
    add(first, 'code', 'r1 / S1 / Drawing B')
    add(first, 'h3', 'Inconclusive')
    add(first, 'p', 'The reading fits, but its interval extends 0.02 mm beyond the upper limit.')
    add(first, 'pre', 'Interval  10.01–10.07 mm\nAllowed    9.95–10.05 mm')
    add(first, 'p', 'Repeat with lower uncertainty before deciding.')
    const detail = add(first, 'details', '')
    summary = add(detail, 'summary', 'Inspect the reading')
    add(detail, 'p', 'inspection-1 · 10.04 ± 0.03 mm at 20 °C. Only this specimen and dimension.')
    const next = add(root, 'article', '')
    add(next, 'code', 'r2 / S2 / Drawing C')
    add(next, 'h3', 'Not run · Blocked')
    add(next, 'p', 'No observation. S1 cannot establish the result for S2. Inspect S2 under drawing C.')
  }
  update(initial)
  return {
    update,
    focus() { summary?.focus() },
    dispose() {
      disposed = true
      session = summary = undefined
      root.remove()
    }
  }
}

export default {
  id: 'iron-bird-proof',
  activate(host) {
    return host.ui.registerPanel({ id: 'iron-bird-proof', label: 'Proof', mount })
  }
}
