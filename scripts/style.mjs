export const sections = ['What Problem This Solves', 'User Impact', 'Why This Change Was Made', 'Evidence']
export const forms = {
  Feature: ['Summary', 'Problem to solve', 'Proposed solution', 'Impact', 'Evidence/examples'],
  Bug: ['Summary', 'Steps to reproduce', 'Expected behavior', 'Actual behavior', 'Iron Bird revision', 'Operating system', 'Impact and severity', 'Evidence'],
  'Docs Bug': ['Summary', 'Affected docs path(s) or URL(s)', 'Steps to reproduce / verify', 'Expected docs behavior/content', 'Actual docs behavior/content', 'Impact', 'Evidence']
}

export function visible(body) {
  return (body ?? '').replaceAll('\r','').replace(/<!--[\s\S]*?(?:-->|$)/g,'')
    .replace(/^(?:```|~~~).*?(?:^(?:```|~~~)[^\n]*|(?![\s\S]))/gms,'')
}

function requireSections(body, headings, level) {
  const chunks = visible(body).split(/^#{1,6} +/m)
  for (const name of headings) {
    const hits = chunks.slice(1).filter(chunk => chunk.split('\n')[0].trim() === name)
    if (hits.length !== 1 || !visible(body).split('\n').includes(level + ' ' + name))
      throw Error('Expected one heading: ' + name)
    const content = hits[0].split('\n').slice(1).join('\n').trim()
    if (!content || /^(?:todo|tbd|n\/a|_?no response_?|-+)\.?$/i.test(content))
      throw Error('Missing details: ' + name)
  }
}

export function issueStyle({title, body}) {
  const type = /^\[(Feature|Bug|Docs Bug)\]: \S/.exec(title)?.[1]
  if (!type) throw Error('Use [Feature]:, [Bug]: or [Docs Bug]: and an outcome')
  requireSections(body, forms[type], '###')
}

export function prStyle({title, body}) {
  if (!/^(feat|fix|improve|refactor|docs|chore)(\([^()\n]+\))?: \S/.test(title))
    throw Error('Expected type: outcome')
  requireSections(body, sections, '##')
  const links = [...visible(body).matchAll(/^Related: #([1-9]\d*) *$/gm)].map(m => m[1])
  if (!links.length) throw Error('Expected visible Related: #N')
  return links
}
