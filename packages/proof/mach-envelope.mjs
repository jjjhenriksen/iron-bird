// The caller supplies the model's validated closed interval. This checks
// only the Mach coordinate, not the model, other axes or physical safety.
export function checkMach(mach, { minimumMach, maximumMach }) {
  if (![mach, minimumMach, maximumMach].every(n => Number.isFinite(n) && n >= 0) ||
      minimumMach > maximumMach) {
    throw new TypeError('Expected nonnegative Mach numbers and ordered limits')
  }
  const outside = mach < minimumMach ? 'below' : mach > maximumMach ? 'above' : null
  return {
    mach, minimumMach, maximumMach,
    status: outside ? 'extrapolation' : 'in-range',
    outside
  }
}
