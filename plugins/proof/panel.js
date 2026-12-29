import { inspect, inspectionDemo } from './inspection.js'

// Validate the spelling first: converting a finer reading to Number could
// round an interval into tolerance. A blank uncertainty is not zero.
function millimetres(text) {
  if (!/^(?:\d{1,7}(?:\.\d{1,6})?|\.\d{1,6})$/.test(text) || Number(text) > 1e6)
    throw Error('Use 0 to 1,000,000 mm with at most six decimal places.')
  return Number(text)
}

function mount(container, initial) {
  function add(parent, tag, text = '', style = '') {
    const node = container.ownerDocument.createElement(tag)
    node.textContent = text
    node.className = style
    parent.append(node)
    return node
  }
  const root = add(container, 'section', '', 'ib-proof')
  root.setAttribute('aria-label', 'Proof inspection')
  let session, agent, focusTarget, disposed = false

  // Only synthetic, mount-local trials. Never attach edited numbers to a
  // fixture's observation ID or use an S1 reading for the next revision.
  function render() {
    const { before, pending } = inspectionDemo()
    const { contract, observation } = before
    add(add(root, 'header', '', 'ib-header'), 'h2', 'Iron Bird / Proof')
    add(root, 'p', 'Synthetic preview · Nothing saved or approved.')
    function scope(pin) {
      add(root, 'h3', pin.specimenId + ' · ' + pin.dimension)
      add(root, 'p', pin.id + ' · Revision ' + pin.revision + ' · Drawing ' + pin.designRevision +
        ' · ' + pin.asBuilt + ' · ' + pin.conditions)
    }
    scope(contract)
    const form = add(root, 'form')
    form.autocomplete = 'off'
    const grid = add(form, 'div', '', 'ib-grid')
    function field(label) {
      const input = add(add(grid, 'label', label), 'input')
      input.inputMode = 'decimal'
      return input
    }
    const reading = field('Reading (mm)')
    const spread = field('Expanded uncertainty (mm)')
    focusTarget = reading
    const bar = add(form, 'div', '', 'ib-controls')
    add(bar, 'button', 'Compare').type = 'submit'
    const reset = add(bar, 'button', 'Reset')
    reset.setAttribute('aria-label', 'Reset example')
    reset.type = 'button'
    const status = add(root, 'div')
    status.setAttribute('role', 'status')
    status.setAttribute('aria-atomic', 'true')

    function message(title, note) {
      status.replaceChildren()
      add(status, 'strong', title)
      add(status, 'p', note)
    }
    function show(result) {
      if (result.status === 'blocked') return message('Not run · Blocked', result.reason)
      const { allowed, interval, observation } = result
      const label = { accepted: 'Accepted interval', rejected: 'Rejected interval', inconclusive: 'Inconclusive' }
      status.replaceChildren()
      add(status, 'strong', label[result.status])
      add(status, 'p', 'Interval: ' + interval.join('–') + ' mm')
      // Both bars share a linear axis. Text, not pixel precision, is decisive.
      const scale = add(status, 'div', '', 'ib-scale')
      scale.setAttribute('aria-hidden', 'true')
      const start = Math.min(allowed[0], interval[0])
      const span = Math.max(allowed[1], interval[1]) - start
      function range(tag, [low, high]) {
        const line = add(scale, tag)
        line.style.left = 3 + 94 * (low - start) / span + '%'
        line.style.width = 94 * (high - low) / span + '%'
      }
      range('span', allowed)
      range('i', interval)
      add(status, 'p', 'Allowed: ' + allowed.join('–') + ' mm')
      add(status, 'p', result.reason)
      add(status, 'small', observation.id + ' · ' + observation.source)
    }
    let trial = 0
    form.oninput = () => message('Not run', 'Inputs changed. Compare again.')
    form.onsubmit = event => {
      event.preventDefault()
      if (disposed || root.hidden || focusTarget !== reading) return
      const value = reading.value.trim(), uncertainty = spread.value.trim()
      if (!value && !uncertainty) return show(inspect(contract))
      if (!value || !uncertainty) return message('Not run', 'Supply both a reading and its expanded uncertainty.')
      try {
        show(inspect(contract, {
          ...observation, value: millimetres(value), expandedUncertainty: millimetres(uncertainty),
          id: 'trial-' + ++trial, source: 'local what-if', author: 'synthetic input',
          recordedAt: new Date().toISOString()
        }))
      } catch (error) {
        message('Not run · Invalid input', error.message)
      }
    }
    reset.onclick = () => {
      reading.value = String(observation.value)
      spread.value = String(observation.expandedUncertainty)
      show(before)
    }
    reset.onclick()
    scope(pending.contract)
    add(root, 'strong', 'Not run · Blocked')
    add(root, 'p', pending.reason)
    add(root, 'p', '“The needle wobbles. My principles do not.” — Pip', 'ib-note')
  }

  function update(ctx) {
    if (disposed) return
    const { sessionKey, agentId } = ctx.props ?? {}
    const hidden = ctx.presented === false
    if (focusTarget && !hidden && session === sessionKey && agent === agentId) return
    root.replaceChildren()
    focusTarget = undefined
    root.hidden = hidden
    session = sessionKey
    agent = agentId
    if (hidden) return
    if (typeof session !== 'string' || !session.trim())
      return void add(root, 'p', 'Select a session to inspect synthetic evidence.')
    if (!globalThis.crypto?.randomUUID)
      return void add(root, 'p', 'Not run · A secure browser context is required for Proof.')
    render()
  }
  function dispose() {
    if (disposed) return
    disposed = true
    focusTarget = session = agent = undefined
    root.replaceChildren()
    root.remove()
    initial.signal?.removeEventListener('abort', dispose)
  }
  if (initial.signal?.aborted) dispose()
  else {
    initial.signal?.addEventListener('abort', dispose)
    update(initial)
  }
  return { update, dispose, focus() { focusTarget?.focus() } }
}

export default {
  id: 'iron-bird-proof',
  activate(host) { return host.ui.registerPanel({ id: 'inspection', label: 'Proof', mount }) }
}
