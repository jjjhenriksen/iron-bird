// Inclusive bounds on signed force, not point measurements.
export function assessForceBound({ relation, newtons }, { minimumN, maximumN }) {
  if (!['>=', '<='].includes(relation) ||
      ![newtons, minimumN, maximumN].every(Number.isSafeInteger) || minimumN > maximumN) {
    throw new TypeError('Expected an inclusive bound and ordered whole-newton limits')
  }
  const lower = relation === '>='
  const minimum = lower
    ? (newtons >= minimumN ? 'accepted' : 'inconclusive')
    : (newtons < minimumN ? 'rejected' : 'inconclusive')
  const maximum = lower
    ? (newtons > maximumN ? 'rejected' : 'inconclusive')
    : (newtons <= maximumN ? 'accepted' : 'inconclusive')
  return { reading:{ relation, newtons }, limits:{ minimumN, maximumN }, minimum, maximum }
}
