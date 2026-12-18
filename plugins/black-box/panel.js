// A local teaching case, not session history. No transcript, storage or RPC access.
const events = [
  { id: 'E1', time: '10:05', actor: 'Bench', text: 'S1 bore recorded as 10.03 mm.' },
  { id: 'E2', time: '10:12', actor: 'Recorder', amends: 'E1',
    text: 'Transcription corrected to 10.08 mm.' },
  { id: 'D1', time: '10:14', actor: 'Reviewer', cites: ['E2', 'E3'],
    text: 'Hold acceptance pending the calibration record.' }
]

function mount(container, initial) {
  const element = (parent, tag, text) => {
    const node = container.ownerDocument.createElement(tag)
    if (text) node.textContent = text
    parent.append(node)
    return node
  }
  const root = element(container, 'section')
  root.className = 'ib-replay'
  root.setAttribute('aria-label', 'Black Box replay')
  let sessionKey, agentId, signal, disposed = false

  function dispose() {
    disposed = true
    signal?.removeEventListener('abort', dispose)
    root.remove()
  }

  function update({ props, signal: next }) {
    if (disposed) return
    if (next.aborted) return dispose()
    signal?.removeEventListener('abort', dispose)
    signal = next
    signal.addEventListener('abort', dispose, { once: true })
    if (root.firstChild && props.sessionKey === sessionKey && props.agentId === agentId) return
    sessionKey = props.sessionKey
    agentId = props.agentId
    root.replaceChildren()
    element(root, 'small', 'BLACK BOX  /  SYNTHETIC REPLAY')
    if (!sessionKey?.trim()) {
      element(root, 'p', 'No session selected. Replay unavailable.')
      return
    }
    element(root, 'h2', 'S1 bore · Drawing B')
    element(root, 'p', 'Read-only example. Not live history or proof of acceptance.')
    element(root, 'strong', 'On hold · E1 amended, E3 missing')
    element(root, 'p', 'Next: reviewer checks the calibration record.')
    const details = element(root, 'details')
    element(details, 'summary', 'Inspect sample history')
    element(details, 'p', '16 Dec 2026 · UTC−08:00 · Append order')
    const list = element(details, 'ol')
    const seen = new Set()
    for (const event of events) {
      const row = element(list, 'li')
      element(row, 'code', [event.id, event.time, event.actor].join(' · '))
      if (event.amends) element(row, 'strong', 'Amendment · changed ' + event.amends)
      if (event.cites) {
        element(row, 'strong', 'Disposition · On hold')
        for (const id of event.cites) {
          element(row, 'span', (seen.has(id) ? 'Cited: ' : 'Missing evidence: ') + id)
        }
      }
      element(row, 'p', event.text)
      seen.add(event.id)
    }
  }
  update(initial)
  return { update, dispose }
}

export default {
  id: 'iron-bird-black-box',
  activate(host) {
    return host.ui.registerPanel({ id: 'history', label: 'Black Box', mount })
  }
}
