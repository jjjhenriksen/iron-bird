const messages = Object.freeze({
  empty: 'Empty — No evidence supplied.',
  loading: 'Loading — No result yet.',
  error: 'Error — Could not load evidence.',
  stale: 'Stale — Evidence belongs to a different revision.',
  populated: 'Evidence available — No disposition implied.',
});

export function evidenceView(input) {
  const state = input?.state;
  if (!['empty', 'loading', 'error', 'stale', 'populated'].includes(state)) {
    return { state: 'error', label: messages.error };
  }
  if (state !== 'populated') return { state, label: messages[state] };
  const { revision, evidence } = input;
  if (typeof revision !== 'string' || !revision.trim() ||
      typeof evidence?.revision !== 'string' || !evidence.revision.trim() ||
      typeof evidence?.observation !== 'string' || !evidence.observation.trim()) {
    return { state: 'error', label: messages.error };
  }
  if (evidence.revision !== revision) return { state: 'stale', label: messages.stale };
  return { state, label: messages[state], observation: evidence.observation };
}

// Keep the live region mounted, and never replace the focused control.
export function renderEvidence({ status, observation }, input) {
  const view = evidenceView(input);
  status.textContent = view.label;
  observation.textContent = view.observation ?? '';
  observation.hidden = view.observation === undefined;
  return view.state;
}
