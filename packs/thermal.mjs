// Synthetic two-state cycle with constant on-power and zero off-power.
export function averageWatts(onWatts, dutyPercent) {
  if (!Number.isFinite(onWatts) || onWatts < 0 ||
      !Number.isFinite(dutyPercent) || dutyPercent < 0 || dutyPercent > 100) {
    throw new RangeError('Expected nonnegative watts and duty from 0 to 100 percent')
  }
  return onWatts * (dutyPercent / 100)
}

if (import.meta.main) {
  console.log('Synthetic: 10 W on, 0 W off, 25% duty.')
  console.log('Average:', averageWatts(10, 25), 'W. Peak temperature is unknown.')
}
