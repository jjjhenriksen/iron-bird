import { tool } from './trace.mjs'

// Accept only decimals that round-trip through the tool's numeric interface.
// Distinct accepted inputs must never collapse onto the same threshold.
export function decimal(value, field) {
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value))
    throw Error('Use plain decimal numbers for the limit and bounds.')
  const [whole, fraction = ''] = value.replace(/^[+-]/, '').split('.')
  const tail = fraction.replace(/0+$/, '')
  const magnitude = (whole.replace(/^0+/, '') || '0') + (tail ? '.' + tail : '')
  const n = Number(magnitude)
  if (!Number.isFinite(n) || String(n) !== magnitude)
    throw Error('Unsupported precision or range for ' + field + '. Change units and retry.')
  return value.startsWith('-') && n !== 0 ? -n : n
}

function mount(container, initial) {
  const doc = container.ownerDocument
  const root = doc.createElement('section')
  root.className = 'ib-req'
  container.append(root)
  function add(parent, tag, text = '', style = '') {
    const node = doc.createElement(tag)
    node.textContent = text
    node.className = style
    parent.append(node)
    return node
  }
  add(add(root, 'header', '', 'ib-header'), 'h2', 'Iron Bird / Requirements')
  add(root, 'p', 'Synthetic preview · Local only', 'ib-note')
  add(root, 'p', 'Compare a closed interval. No evidence is attached, saved or approved.')
  const form = add(root, 'form')
  form.autocomplete = 'off'
  const grid = add(form, 'div', '', 'ib-grid')
  const fields = {}
  const example = {}
  for (const [key, label, value] of [
    ['project', 'Project', 'Bench'], ['requirement', 'Requirement', 'R1'],
    ['revision', 'Requirement revision', '2'], ['design', 'Design', 'Controller'],
    ['version', 'Design revision', 'B'], ['quantity', 'Quantity', 'Startup'],
    ['condition', 'Condition', 'Cold'], ['unit', 'Unit', 'ms'],
    ['rule', 'Rule', '<='], ['limit', 'Limit', '200'],
    ['lower', 'Lower bound', '199'], ['upper', 'Upper bound', '201']
  ]) {
    const input = add(add(grid, 'label', label), key === 'rule' ? 'select' : 'input')
    if (key === 'rule') {
      for (const op of ['<=', '<', '>=', '>']) add(input, 'option', op)
    } else {
      input.required = true
      input.maxLength = 128
    }
    fields[key] = input
    example[key] = value
  }
  const bar = add(form, 'div', '', 'ib-controls')
  const compare = add(bar, 'button', 'Compare')
  compare.type = 'submit'
  const load = add(bar, 'button', 'Try example')
  load.type = 'button'
  const clear = add(bar, 'button', 'Clear')
  clear.type = 'button'
  const status = add(root, 'p')
  status.setAttribute('role', 'status')
  status.setAttribute('aria-atomic', 'true')
  let identity, generation = 0, disposed = false
  function reset(message = 'Empty · Enter values or try the example.') {
    generation++
    form.reset()
    status.textContent = message
  }
  clear.onclick = () => reset()
  load.onclick = () => {
    reset('Example loaded · Compare when ready.')
    for (const [key, value] of Object.entries(example)) fields[key].value = value
  }
  form.oninput = () => {
    generation++
    status.textContent = 'Inputs changed · Compare again.'
  }
  form.onsubmit = async event => {
    event.preventDefault()
    if (disposed || root.hidden) return
    const run = ++generation
    status.textContent = 'Comparing…'
    try {
      const values = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value.trim()]))
      if (Object.values(values).some(value => !value)) throw Error('Complete every field.')
      const number = key => decimal(values[key], key)
      const lower = number('lower'), upper = number('upper')
      if (lower > upper) throw Error('Lower bound exceeds upper bound.')
      const pin = (id, revision) => ({ schemaVersion: 1, projectId: values.project, id, revision })
      const design = pin(values.design, values.version)
      const { quantity, unit, condition } = values
      const scope = { ...pin(values.requirement, values.revision), quantity, unit, condition }
      const requirement = { ...scope, comparator: values.rule, limit: number('limit'), method: 'test' }
      const answer = { ...pin('source:' + scope.id, scope.revision), words: quantity + ' under ' + condition }
      const { details } = await tool.execute('panel', {
        answer, requirement, design, interval: { ...scope, design, lower, upper }, evidence: []
      })
      if (run !== generation) return
      const { bounds, rows, draft } = details
      status.textContent = [
        'Comparison: ' + bounds.outcome + ' · Evidence: ' + rows[0].status,
        draft.quantity + ' under ' + draft.condition + ': [' + bounds.lower + ', ' + bounds.upper +
          '] ' + draft.unit + ' vs ' + draft.comparator + ' ' + draft.limit + ' ' + draft.unit,
        draft.projectId + ' / ' + draft.id + '@' + draft.revision + ' on ' + design.id + '@' + design.revision
      ].join('\n')
    } catch (error) {
      if (run === generation) status.textContent = 'Cannot compare · ' + error.message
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
    generation++
    root.remove()
    initial.signal.removeEventListener('abort', dispose)
  }
  initial.signal.addEventListener('abort', dispose)
  if (initial.signal.aborted) dispose()
  else update(initial)
  return { update, dispose, focus() { if (!disposed && !root.hidden) fields.project.focus() } }
}

export default {
  id: 'iron-bird-requirements',
  activate(host) { return host.ui.registerPanel({ id: 'comparison', label: 'Requirements', mount }) }
}
