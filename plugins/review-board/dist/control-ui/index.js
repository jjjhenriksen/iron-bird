// Offline examples only. Session names select fixtures, never permissions.
function render(root, { props, presented }) {
  root.replaceChildren()
  if (!presented) return
  function add(tag, text, parent = root) {
    const node = root.ownerDocument.createElement(tag)
    node.textContent = text
    parent.append(node)
    return node
  }
  add('small', 'Synthetic example · Read only')
  add('h2', 'Review Board')
  const { sessionKey, agentId } = props
  if (agentId == null || agentId === 'demo') {
    if (sessionKey === 'agent:demo:sealed') {
      add('p', '2 of 2 reports sealed')
      return
    }
    if (sessionKey === 'agent:demo:revealed') {
      add('code', 'CR-002 / r1 · S1 bore · Drawing B')
      add('p', 'Acceptance disputed. No live inspection.')
      for (const [title, text] of [
        ['Finding', 'The repeat reading falls inside tolerance: 10.02–10.04 mm.'],
        ['Dissent', 'The first reading crosses the limit. A quote cannot replace the repeat reading.']
      ]) {
        const section = add('section', '')
        add('h3', title, section)
        add('p', text, section)
      }
      add('p', 'Rerun: Not run. The student can challenge the reading in chat.')
      return
    }
  }
  add('p', 'No example for this session.')
}

function mount(container, initial) {
  const root = container.ownerDocument.createElement('section')
  root.className = 'ib-review-board'
  root.tabIndex = 0
  root.setAttribute('aria-label', 'Review Board')
  container.append(root)
  let signal
  let disposed = false
  function dispose() {
    disposed = true
    signal?.removeEventListener('abort', dispose)
    root.replaceChildren()
    root.remove()
  }
  function update(context) {
    if (disposed) return
    signal?.removeEventListener('abort', dispose)
    signal = context.signal
    if (signal.aborted) return dispose()
    signal.addEventListener('abort', dispose, { once: true })
    render(root, context)
  }
  update(initial)
  return { update, focus() { if (!disposed) root.focus() }, dispose }
}

export default {
  id: 'iron-bird-review-board',
  activate(host) {
    return host.ui.registerPanel({ id: 'review-board', label: 'Review Board', mount })
  }
}
