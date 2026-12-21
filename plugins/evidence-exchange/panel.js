import { validate } from './validate.js'

function compact(text) {
  const value = JSON.parse(text)
  if (JSON.stringify(value) !== text.trim()) throw Error('Use compact JSON without edits.')
  return value
}

export async function compare(bundleText, criteriaText) {
  const bundle = compact(bundleText)
  const criteria = compact(criteriaText)
  if (!criteria || typeof criteria !== 'object' || Array.isArray(criteria) ||
      Object.hasOwn(criteria, 'bundle')) throw Error('Select independent receiver criteria.')
  const texts = [bundle.manifest, ...Object.values(bundle.files)]
  if (texts.length > 257 || texts.some(s => typeof s !== 'string'))
    throw Error('Use at most 256 text records.')
  const hashes = new Map()
  await Promise.all(texts.map(async s => {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
    hashes.set(s, Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join(''))
  }))
  return validate({ ...criteria, bundle }, s => {
    if (!hashes.has(s)) throw Error('Missing file digest')
    return hashes.get(s)
  })
}

function mount(container, initial) {
  function add(parent, tag, text = '', style = '') {
    const node = container.ownerDocument.createElement(tag)
    node.textContent = text
    node.className = style
    parent.append(node)
    return node
  }
  const root = add(container, 'section', '', 'ib-exchange')
  add(add(root, 'header', '', 'ib-header'), 'h2', 'Iron Bird / Evidence Exchange')
  add(root, 'p', 'Synthetic files only · Local preview', 'ib-note')
  add(root, 'p', 'Use criteria kept separately from the sender. A match checks bytes, not identity or approval. Nothing is uploaded or saved.')
  add(root, 'p', 'Compact UTF-8 JSON · 1 MiB per file · up to 256 records')
  function picker(label) {
    const field = add(add(root, 'label', label), 'input')
    field.type = 'file'
    field.accept = '.json,application/json'
    return field
  }
  const input = picker('Evidence bundle')
  const pins = picker('Receiver criteria')
  const clear = add(add(root, 'div', '', 'ib-controls'), 'button', 'Clear both files')
  clear.type = 'button'
  const status = add(root, 'p')
  status.setAttribute('role', 'status')
  const details = add(root, 'div')
  let identity, generation = 0, disposed = false
  function reset() {
    generation++
    input.value = pins.value = ''
    details.replaceChildren()
    status.textContent = 'Choose a bundle and receiver criteria to compare.'
  }
  clear.onclick = reset
  input.onchange = pins.onchange = async () => {
    if (disposed || root.hidden) return reset()
    const run = ++generation
    details.replaceChildren()
    const files = [input.files[0], pins.files[0]]
    if (!files.every(Boolean)) {
      status.textContent = files[0] ? 'Choose receiver criteria.' : 'Choose an evidence bundle.'
      return
    }
    status.textContent = 'Checking files…'
    try {
      if (files.some(file => file.size > 1048576)) throw Error('Choose files up to 1 MiB.')
      const texts = await Promise.all(files.map(async file =>
        new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())))
      if (run !== generation) return
      const result = await compare(...texts)
      if (run !== generation) return
      const list = add(details, 'dl')
      for (const [key, value] of [['Project', result.projectId], ['Revision', result.revision],
        ['Manifest SHA-256', result.manifestSha256]]) {
        add(list, 'dt', key)
        add(list, 'dd', JSON.stringify(value))
      }
      add(details, 'h3', 'Declared sources')
      for (const record of result.records) {
        const row = add(details, 'dl')
        for (const key of ['id', 'actor', 'source']) {
          add(row, 'dt', key)
          add(row, 'dd', JSON.stringify(record[key]))
        }
      }
      status.textContent = 'Matches receiver criteria · Records: ' + result.records.length + ' · Not approved'
    } catch (error) {
      if (run === generation) status.textContent = 'Cannot confirm match · ' +
        (error.constructor === Error ? error.message : 'Check both JSON files and their format.')
    }
  }
  function update(ctx) {
    if (disposed) return
    const next = JSON.stringify([ctx.props.agentId, ctx.props.sessionKey])
    if (identity !== next || ctx.presented === false) reset()
    identity = next
    root.hidden = ctx.presented === false
  }
  function dispose() {
    disposed = true
    reset()
    root.remove()
    initial.signal.removeEventListener('abort', dispose)
  }
  initial.signal.addEventListener('abort', dispose)
  if (initial.signal.aborted) dispose()
  else update(initial)
  return { update, dispose, focus() { if (!disposed && !root.hidden) input.focus() } }
}

export default {
  id: 'iron-bird-evidence-exchange',
  activate(host) { return host.ui.registerPanel({ id: 'compare', label: 'Evidence Exchange', mount }) }
}
