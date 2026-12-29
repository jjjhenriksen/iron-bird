// Inspect saved revision pins and optional responsibility, never authenticate a file.
export function inspect(text) {
  const record = JSON.parse(text)
  if (JSON.stringify(record) !== text.trim())
    throw Error('Use compact JSON from JSON.stringify(readProject(...)) without edits.')
  const exact = (row, keys) => row && typeof row === 'object' && !Array.isArray(row) &&
    Object.keys(row).length === keys.length && keys.every(k => Object.hasOwn(row, k))
  const label = s => typeof s === 'string' && s.length && s.trim() === s
  const hasPlan = Object.hasOwn(record ?? {}, 'responsibility')
  const keys = hasPlan ? ['manifest', 'responsibility'] : ['manifest']
  // Accept direct ID-based tool details, but never use or display an edit guard.
  if (Object.hasOwn(record ?? {}, 'editToken') && typeof record.editToken === 'string' &&
      /^[0-9a-f]{64}$/.test(record.editToken)) keys.push('editToken')
  if (!exact(record, keys))
    throw Error('Select a saved Project record.')
  const { manifest: m, responsibility: r } = record
  if (m?.schemaVersion !== 1 || ![m.projectId, m.id, m.name].every(label) ||
      !Number.isSafeInteger(m.revision) || m.revision < 1)
    throw Error('Check project, snapshot and revision. The pins are missing or invalid.')
  const pins = { name: m.name, projectId: m.projectId, snapshotId: m.id, revision: m.revision }
  if (!hasPlan) return pins
  if (!exact(r, ['projectId', 'snapshotId', 'revision', 'scope', 'assemblies']) ||
      r.projectId !== m.projectId || r.snapshotId !== m.id || r.revision !== m.revision)
    throw Error('Check project, snapshot and revision. The pins are missing or do not match.')
  if (!label(r.scope) || !Array.isArray(r.assemblies) || !r.assemblies.length)
    throw Error('Scope and assemblies are required.')
  const seen = new Set()
  for (const row of r.assemblies) {
    if (!exact(row, ['assemblyId', 'owner']) || !label(row.assemblyId) ||
        !label(row.owner) || seen.has(row.assemblyId))
      throw Error('Each assembly needs a unique ID and a named owner.')
    seen.add(row.assemblyId)
  }
  return { name: m.name, ...r }
}

export function fileStatus(r) {
  const detail = r.assemblies
    ? 'Responsibility pins match · Assemblies: ' + r.assemblies.length
    : 'No responsibility plan in this file'
  return 'File revision ' + r.revision + ' · ' + detail
}

function mount(container, initial) {
  function add(parent, tag, text = '', style = '') {
    const node = container.ownerDocument.createElement(tag)
    node.textContent = text
    node.className = style
    parent.append(node)
    return node
  }
  const root = add(container, 'section', '', 'ib-project')
  add(add(root, 'header', '', 'ib-header'), 'h2', 'Iron Bird / Project')
  add(root, 'p', 'Synthetic files only · Local preview', 'ib-note')
  add(root, 'p', 'Inspect a saved revision. No upload or write. File origin, latest revision and owner authority are not verified.')
  const input = add(add(root, 'label', 'Project record · compact JSON, up to 1 MiB'), 'input')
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
    status.textContent = 'Empty · Choose a file to see the saved revision.'
  }
  clear.onclick = reset
  input.onchange = async () => {
    const file = input.files[0]
    if (!file || disposed || root.hidden) return reset()
    details.replaceChildren()
    const run = ++generation
    status.textContent = 'Reading revision…'
    try {
      if (file.size > 1048576) throw Error('Choose a file up to 1 MiB.')
      const bytes = await file.arrayBuffer()
      if (run !== generation) return
      const r = inspect(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      add(details, 'h3', r.name)
      const list = add(details, 'dl')
      for (const [label, value] of [['Project', r.projectId], ['Snapshot', r.snapshotId],
        ['Revision', r.revision]]) {
        add(list, 'dt', label)
        add(list, 'dd', value)
      }
      status.textContent = fileStatus(r)
      if (!r.assemblies) return
      add(list, 'dt', 'Scope')
      add(list, 'dd', r.scope)
      add(details, 'h3', 'Assembly owners')
      const owners = add(details, 'dl')
      for (const row of r.assemblies) {
        add(owners, 'dt', row.assemblyId)
        add(owners, 'dd', row.owner)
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
  id: 'iron-bird-project',
  activate(host) { return host.ui.registerPanel({ id: 'revision', label: 'Project', mount }) }
}
