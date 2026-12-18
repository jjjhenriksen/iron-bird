// This synthetic observation belongs to one resolved fixture, never its forks.
export function readingFor({ record, view }) {
  if (!['proof', 'replay'].includes(view) ||
      record?.projectId !== 'retry-bench' || record.revision !== 'A1') return null
  return {
    summary: 'Stale: runner changed. Repeat the normal path before relying on this reading.',
    title: 'E-182 · 182 ms',
    details: 'Synthetic runner · 19:04 UTC · retry-bench A1 · normal path only. ' +
      'Uncertainty not reported. Stale: runner changed after capture. ' +
      'Retry not run. Repeat on the current runner.',
  }
}
