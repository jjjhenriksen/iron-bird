const sections = ['artifacts', 'roles', 'methods', 'milestones', 'evidence', 'integrations']

function entries(value, label) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype || !Object.keys(value).length)
    throw new TypeError('Expected a nonempty record: ' + label)
  return Object.entries(value)
}

// Only suggestions compose. The caller supplies policy on a separate channel.
export function composeProject(protectedPolicy, ...templates) {
  entries(protectedPolicy, 'protectedPolicy')
  if (!templates.length) throw new TypeError('Supply a project template')
  const defaults = Object.fromEntries(sections.map(section => [section, {}]))
  for (const template of templates) {
    for (const key of Object.keys(template))
      if (!sections.includes(key)) throw new TypeError('Unexpected template field: ' + key)
    for (const section of sections) {
      if (section === 'integrations' && !Object.hasOwn(template, section)) continue
      const target = defaults[section]
      for (const [id, text] of entries(template[section], section)) {
        const path = section + '.' + id
        if (!/^[a-z][a-z0-9-]*$/.test(id) || typeof text !== 'string' || !text.trim())
          throw new TypeError('Invalid suggestion: ' + path)
        if (Object.hasOwn(target, id) && target[id] !== text)
          throw new TypeError('Conflicting defaults: ' + path)
        target[id] = text
      }
    }
  }
  return { protectedPolicy: structuredClone(protectedPolicy), defaults }
}
