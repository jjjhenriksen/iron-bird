// Finite graph BFS 1.0.0. Nodes encode guard position and motor state.
export function check(graph) {
  const queue = [['open/off']]
  const seen = new Set()
  for (const path of queue) {
    const state = path.at(-1)
    if (seen.has(state)) continue
    seen.add(state)
    if (state === 'open/on')
      return { verdict: 'Failed', explored: seen.size, counterexample: path }
    for (const next of graph[state]) queue.push([...path, next])
  }
  return { verdict: 'Passed', explored: seen.size }
}
