// Synthetic catalog pins, not published package versions. Contract 1 only.
const catalog = new Map([
  ['proof', '1.0.0'],
  ['black-box', '1.1.0'],
  ['checkride', '1.0.0'],
])

// Accept JSON data, not executable provider objects. No installation step.
export function selectBundle(json) {
  if (typeof json !== 'string') throw new TypeError('Expected selection JSON')
  const pins = JSON.parse(json)
  if (!Array.isArray(pins) || !pins.length) throw new TypeError('Select components')
  const seen = new Set()
  return pins.map(pin => {
    if (!pin || !Object.hasOwn(pin, 'id') || !Object.hasOwn(pin, 'version') ||
        Object.keys(pin).length !== 2) throw new TypeError('Only id and version are allowed')
    const { id, version } = pin
    if (!catalog.has(id) || catalog.get(id) !== version)
      throw new TypeError('Unsupported component or version')
    if (seen.has(id)) throw new TypeError('Duplicate component')
    seen.add(id)
    return { id, version }
  })
}
