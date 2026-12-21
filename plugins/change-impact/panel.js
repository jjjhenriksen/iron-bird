export function inspect(text) {
  const input = JSON.parse(text)
  if (JSON.stringify(input) !== text.trim()) throw Error('Use compact JSON.stringify output.')
  if (!Array.isArray(input?.records) || input.records.length > 500) throw Error('Supply up to 500 records.')
  try {
    return preview(input)
  } catch {
    throw Error('Check project, record IDs, dependency pins and the revision change.')
  }
}

function mount(container, initial) {
  function add(parent, tag, text = '', style = '') {
    const node = container.ownerDocument.createElement(tag)
    node.textContent = text
    node.className = style
    parent.append(node)
    return node
  }
  const root = add(container, 'section', '', 'ib-impact')
  add(add(root, 'header', '', 'ib-header'), 'h2', 'Iron Bird / Change Impact')
  add(root, 'p', 'Synthetic files only · Local preview', 'ib-note')
  add(root, 'p', 'Supplied links only. Stale records cannot support acceptance. No upload, write, rerun or approval.')
  const input = add(add(root, 'label', 'Change request · compact JSON, up to 1 MiB'), 'input')
  input.type = 'file'
  input.accept = '.json,application/json'
  const clear = add(add(root, 'div', '', 'ib-controls'), 'button', 'Clear')
  clear.type = 'button'
  const status = add(root, 'p')
  status.setAttribute('role', 'status')
  const details = add(root, 'div')
  let identity, generation = 0, disposed = false
  function reset() {
    generation++
    input.value = ''
    details.replaceChildren()
    status.textContent = 'Empty · Choose a file to see which records need checking.'
  }
  clear.onclick = reset
  input.onchange = async () => {
    const file = input.files[0]
    if (!file || disposed || root.hidden) return reset()
    details.replaceChildren()
    const run = ++generation
    status.textContent = 'Tracing dependencies…'
    try {
      if (file.size > 1048576) throw Error('Choose a file up to 1 MiB.')
      const bytes = await file.arrayBuffer()
      if (run !== generation) return
      const r = inspect(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      const pin = JSON.stringify
      status.textContent = 'Project ' + pin(r.projectId) + ' · ' + pin(r.component.id) + ' ' +
        pin(r.component.revision) + ' → ' + pin(r.nextRevision) + '\n' +
        r.affected.length + ' affected · ' + r.unchanged.length + ' unchanged'
      for (const row of r.decisions) {
        add(details, 'h3', pin(row.id) + ' · revision ' + pin(row.revision))
        const list = add(details, 'dl')
        for (const [label, value] of [
          ['Status', row.before.status + ' → ' + row.after],
          ['Prior basis', row.before.reason],
          ['Dependency', row.nextObservation ? pin(row.cause) : 'No supplied path to the change'],
          ['Next check', row.nextObservation?.action ?? 'No new check from this change']
        ]) {
          add(list, 'dt', label)
          add(list, 'dd', value)
        }
      }
    } catch (error) {
      if (run === generation) status.textContent = 'Cannot inspect · ' +
        (error.constructor === Error ? error.message : 'Choose a readable UTF-8 JSON record.')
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
  id: 'iron-bird-change-impact',
  activate(host) { return host.ui.registerPanel({ id: 'impact', label: 'Change Impact', mount }) }
}
