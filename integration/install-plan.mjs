// Private synthetic profile, not the abstract bundle selector's contract
// versions. Template pins and component-scoped grants are fixture policy.
const catalog = new Map([
  ['proof', ['plugin', '0.1.0', ['iron_bird_verify_contract']]],
  ['black-box', ['plugin', '0.1.0', ['append']]],
  ['uncertainty', ['skill', '0.1.0', []]],
  ['reviewer', ['template', '1.0.0', ['recommend']]],
  ['systems', ['template', '1.0.0', ['recommend'], ['reviewer']]]
])

// Supply current grants explicitly, including [] for new components.
// Differences are advisory; never install, grant or revoke anything.
export function previewInstall(json) {
  if (typeof json !== 'string') throw TypeError('Supply a JSON selection')
  const pins = JSON.parse(json)
  if (!Array.isArray(pins) || !pins.length) throw TypeError('Select components')
  const seen = new Set()
  const components = pins.map(pin => {
    if (!pin || Object.keys(pin).length !== 3 ||
        !Object.hasOwn(pin, 'current') || !Object.hasOwn(pin, 'id') ||
        !Object.hasOwn(pin, 'version')) throw TypeError('Supply only id, version and current')
    const { id, version, current } = pin
    if (!catalog.has(id)) throw TypeError('Select a known component')
    if (seen.has(id)) throw TypeError('Select ' + id + ' only once')
    seen.add(id)
    const [kind, expected, grants, dependencies = []] = catalog.get(id)
    if (version !== expected) throw TypeError('Pin ' + id + '@' + expected)
    if (!Array.isArray(current) || new Set(current).size !== current.length ||
        current.some(g => typeof g !== 'string' || !g || g !== g.trim()))
      throw TypeError('List distinct current grants for ' + id)
    return { id, version, kind,
      requires:dependencies.map(dep => ({ id:dep, version:catalog.get(dep)[1] })),
      add:grants.filter(g => !current.includes(g)),
      remove:current.filter(g => !grants.includes(g)) }
  })
  for (const component of components)
    for (const dep of component.requires)
      if (!seen.has(dep.id))
        throw TypeError(component.id + ' requires explicit selection of ' + dep.id + '@' + dep.version)
  return { synthetic:true, mode:'preview', components }
}
