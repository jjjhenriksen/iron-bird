// Only a host-owned reader can supply review data. Never consume findings from panel props.
function describe(read, key) {
  const unavailable = 'Review status unavailable. No sealed report count, finding, or dissent can be shown without a trusted review feed.'
  try {
    if (typeof key !== 'string' || !key.trim() || typeof read !== 'function') return unavailable
    const view = read(key)
    if (view?.sessionKey !== key || view.synthetic !== true || view.current !== true) return unavailable
    const { sealed, total, phase } = view
    if (![sealed, total].every(Number.isSafeInteger) || total < 2 || sealed < 0 || sealed > total) return unavailable
    const counts = 'Synthetic review · ' + sealed + ' of ' + total + ' reports sealed.'
    if (phase === 'sealed') {
      if (Reflect.ownKeys(view).some(k => !['sessionKey','synthetic','sealed','total','phase','current'].includes(k))) return unavailable
      return counts
    }
    if (phase !== 'revealed' || sealed !== total || view.allowReveal !== true) return unavailable
    const { findings, dissent } = view
    if (![findings, dissent].every(rows => Array.isArray(rows) &&
      Array.from(rows).every(s => typeof s === 'string' && s.trim()))) return unavailable
    return [counts, 'Findings:', ...(findings.length ? findings : ['None recorded.']),
      'Dissent:', ...(dissent.length ? dissent : ['None recorded.'])].join('\n')
  } catch { return unavailable }
}
export const createReviewPanel = read => function mount(container, initial) {
  const doc = container.ownerDocument
  const root = doc.createElement('section')
  root.className = 'ib-review-board'
  root.setAttribute('aria-label', 'Review Board')
  root.tabIndex = 0
  const header = doc.createElement('header')
  header.className = 'ib-header'
  const title = doc.createElement('h2')
  title.textContent = 'Review Board'
  header.append(title)
  const status = doc.createElement('p')
  status.setAttribute('role', 'status')
  status.textContent = 'Review status unavailable. No sealed report count, finding, or dissent can be shown without a trusted review feed.'
  root.append(header, status)
  container.append(root)
  let signal
  let disposed = false
  function dispose() {
    disposed = true
    signal?.removeEventListener('abort', dispose)
    status.textContent = ''
    root.remove()
  }
  function update(context) {
    if (disposed) return
    signal?.removeEventListener('abort', dispose)
    signal = context.signal
    if (signal.aborted) return dispose()
    signal.addEventListener('abort', dispose, { once: true })
    root.hidden = context.presented === false
    status.textContent = root.hidden ? '' : describe(read, context.props?.sessionKey)
  }
  update(initial)
  return { update, dispose, focus() { if (!disposed && !root.hidden) root.focus() } }
}

export default {
  id: 'iron-bird-review-board',
  activate(host) {
    return host.ui.registerPanel({ id: 'review-board', label: "Review Board", mount: createReviewPanel() })
  }
}
