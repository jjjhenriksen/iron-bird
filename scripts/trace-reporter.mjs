// Emit only terminal observations, never test diagnostics.
export default async function* report(source) {
  for await (const { type, data } of source) {
    if (type !== 'test:pass' && type !== 'test:fail') continue
    const { name, file, nesting, skip, todo } = data
    const status = skip !== undefined || todo !== undefined ? 'skipped' : type === 'test:pass' ? 'passed' : 'failing'
    yield JSON.stringify({ name, file, nesting, status }) + '\n'
  }
}
