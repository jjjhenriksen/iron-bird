// Synthetic worked example only; no authorization or live side effects.
export function review({ baseline, candidate, unit, site, crosswalk } = {}) {
  if (baseline !== 'ST-A' || candidate !== 'ST-B' || unit !== 'U1')
    throw new TypeError('Expected ST-A to ST-B for U1')
  if (crosswalk !== '4:5' || site?.unit !== unit || !['indoor', 'outdoor'].includes(site.category))
    return { baseline, applicability: 'uncertain', next: 'request scope evidence' }
  return site.category === 'indoor'
    ? { baseline, applicability: 'applicable', next: 'review adoption' }
    : { baseline, applicability: 'outside scope', next: 'record exclusion' }
}
