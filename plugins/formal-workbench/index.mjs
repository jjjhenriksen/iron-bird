import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const checker = Object.freeze({ name: 'Finite graph BFS', version: '1.0.0', sha256: 'b7e1b73e64f48f7fea525cb3e6d4bfffccdd59e3c2bd9443353e8733191786ed' })
const models = Object.freeze({
  guarded: { 'open/off': ['closed/off'], 'closed/off': ['open/off', 'closed/on'], 'closed/on': ['closed/off'] },
  faulty: { 'open/off': ['closed/off'], 'closed/off': ['open/off', 'closed/on'], 'closed/on': ['closed/off', 'open/on'], 'open/on': [] }
})
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

async function run(graph) {
  let bytes
  try {
    bytes = await readFile(new URL('./checker.mjs', import.meta.url))
  } catch {
    return { verdict: 'Not run', reason: 'Checker unavailable' }
  }
  if (digest(bytes) !== checker.sha256)
    return { verdict: 'Not run', reason: 'Checker pin mismatch' }
  // Execute only the verified bundled bytes, never a caller path or a second disk read.
  const { check } = await import('data:text/javascript;base64,' + bytes.toString('base64'))
  return check(graph)
}

const tool = {
  name: 'iron_bird_check_interlock',
  label: 'Check synthetic interlock',
  description: 'Check whether an open guard and a running motor can coincide in a fixed synthetic model.',
  parameters: { type: 'object', properties: { model: { type: 'string', enum: Object.keys(models) } },
    required: ['model'], additionalProperties: false },
  async execute(_id, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).length !== 1 || !Object.hasOwn(input, 'model'))
      throw TypeError('Expected only a built-in model ID')
    const model = Object.getOwnPropertyDescriptor(input, 'model').value
    if (typeof model !== 'string' || !Object.hasOwn(models, model))
      throw TypeError('Unknown model')
    const graph = models[model]
    const assumptions = ['Initially open/off', 'Atomic transitions', 'Only listed edges are possible']
    const property = 'The motor is off whenever the guard is open.'
    const result = await run(graph)
    const details = { source: 'synthetic', model, revision: 1, modelHash: digest(JSON.stringify(graph)),
      property, assumptions, checker, ...result }
    const lines = [
      result.verdict + ': synthetic ' + model + ' revision 1 only. No physical test.',
      property, result.reason ?? 'States explored: ' + result.explored,
      'Required checker: ' + checker.name + ' ' + checker.version,
      'Assumptions: ' + assumptions.join('; ')
    ]
    if (result.counterexample) lines.push('Counterexample: ' + result.counterexample.join(' → '))
    lines.push(result.reason ? 'Restore the pinned checker before retrying.' : 'Review the model assumptions before use.')
    return { content: [{ type: 'text', text: lines.join('\n') }], details }
  }
}

export default definePluginEntry({
  id: 'iron-bird-formal-workbench', name: 'Iron Bird Formal Workbench',
  description: tool.description,
  register(api) { api.registerTool(tool) }
})
