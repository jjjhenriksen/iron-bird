// Recheck compact tool details; never trust an imported status or reason.
export function inspect(text) {
  const r = JSON.parse(text)
  const reject = () => { throw Error('Check the synthetic plan, run, revision and source against the original record.') }
  if (JSON.stringify(r) !== text.trim() || r?.synthetic !== true) reject()
  const { plan: p, observation: o } = r
  const pins = ['projectId', 'planId', 'revision', 'kind', 'specimen', 'conditions', 'runId']
  function check(row, extra) {
    const keys = [...pins, ...extra]
    if (!row || Object.keys(row).length !== keys.length ||
        !keys.every(k => Object.hasOwn(row, k) && (
          (k === 'revision' && Number.isSafeInteger(row[k]) && row[k] > 0) ||
          (typeof row[k] === 'string' && row[k].trim())))) reject()
  }
  check(p, ['hold'])
  if (!['held', 'cleared'].includes(p.hold) ||
      !['experiment', 'simulation', 'supervised-test'].includes(p.kind)) reject()
  const recorded = Object.hasOwn(r, 'observation')
  if (Object.keys(r).length !== (recorded ? 5 : 4) ||
      r.status !== (recorded ? 'recorded' : 'not-run')) reject()
  if (recorded) {
    check(o, ['reading', 'author', 'source', 'recordedAt'])
    if (p.hold !== 'cleared' || pins.some(k => o[k] !== p[k]) ||
        !Number.isFinite(instant(o.recordedAt))) reject()
  }
  const reason = p.hold === 'held' ? 'Hold not cleared. Ask the plan owner to review the hold.'
    : recorded ? 'Inspect the source before assessing the reading.'
    : 'No run supplied. Request the recorded observation.'
  if (r.reason !== reason) reject()
  return r
}

function nonblank(value) { return typeof value === 'string' && value.trim() !== '' }
function instant(text) {
  if (!nonblank(text) ||
      !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(text)) {
    return NaN
  }
  const time = Date.parse(text)
  const day = text.slice(0, 10)
  return Number.isFinite(time) && new Date(day).toISOString().startsWith(day) ? time : NaN
}

function mount(container, initial) {
  function add(parent, tag, text = '', style = '') {
    const node = container.ownerDocument.createElement(tag)
    node.textContent = text
    node.className = style
    parent.append(node)
    return node
  }
  const root = add(container, 'section', '', 'ib-stand')
  add(add(root, 'header', '', 'ib-header'), 'h2', 'Iron Bird / Test Stand')
  add(root, 'p', 'Synthetic files only · Local preview', 'ib-note')
  add(root, 'p', 'A recorded reading is not a pass. No test runs here. File origin and latest revision are not verified.')
  const input = add(add(root, 'label', 'Reconciliation details · compact JSON, up to 1 MiB'), 'input')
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
    status.textContent = 'Empty · Choose a file to see the plan and run.'
  }
  clear.onclick = reset
  input.onchange = async () => {
    const file = input.files[0]
    if (!file || disposed || root.hidden) return reset()
    details.replaceChildren()
    const run = ++generation
    status.textContent = 'Checking plan…'
    try {
      if (file.size > 1048576) throw Error('Choose a file up to 1 MiB.')
      const bytes = await file.arrayBuffer()
      if (run !== generation) return
      const r = inspect(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      const { plan, observation } = r
      status.textContent = (observation ? 'Recorded' : 'Not run') + ' · ' + r.reason
      function show(title, rows) {
        add(details, 'h3', title)
        const list = add(details, 'dl')
        for (const [label, value] of rows) {
          add(list, 'dt', label)
          add(list, 'dd', value)
        }
      }
      show('Plan', [['Project', plan.projectId], ['Plan ID', plan.planId],
        ['Revision', JSON.stringify(plan.revision)], ['Run ID', plan.runId], ['Hold', plan.hold],
        ['Kind', plan.kind], ['Specimen', plan.specimen], ['Conditions', plan.conditions]])
      if (observation) show('Matching observation', [['Reading', observation.reading],
        ['Author', observation.author], ['Source', observation.source], ['Recorded at', observation.recordedAt]])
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
  id: 'iron-bird-test-stand',
  activate(host) { return host.ui.registerPanel({ id: 'run', label: 'Test Stand', mount }) }
}
