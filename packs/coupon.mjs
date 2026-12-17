// Synthetic in-plane, undirected axes in whole degrees in one frame per
// specimen. Exact alignment only; no inference about strength or material.
function orientation({ materialDeg, loadDeg }) {
  for (const angle of [materialDeg, loadDeg]) {
    if (!Number.isSafeInteger(angle)) throw new TypeError('Expected whole degrees')
  }
  const relative = ((loadDeg % 180 - materialDeg % 180) % 180 + 180) % 180
  if (relative === 0) return 'longitudinal'
  if (relative === 90) return 'transverse'
  return 'off-axis'
}

export function compareCouponAxes(coupon, target) {
  const sourceAxis = orientation(coupon)
  const targetAxis = orientation(target)
  return { sourceAxis, targetAxis, aligned: sourceAxis !== 'off-axis' && sourceAxis === targetAxis }
}
