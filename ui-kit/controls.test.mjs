import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evidenceView, renderEvidence } from './controls.mjs';

const evidence = { revision: 'B', observation: '10.01–10.07 mm' };

test('current evidence is visible without granting a disposition', () => {
  assert.deepEqual(evidenceView({ state: 'populated', revision: 'B', evidence }), {
    state: 'populated', label: 'Evidence available — No disposition implied.',
    observation: evidence.observation,
  });
});

test('explicit noncurrent states withhold any supplied observation', () => {
  for (const state of ['empty', 'loading', 'error', 'stale']) {
    const view = evidenceView({ state, revision: 'B', evidence });
    assert.equal(view.state, state);
    assert.equal(view.observation, undefined);
  }
});

test('switching to stale removes the previous observation from the DOM nodes', () => {
  const nodes = { status: {}, observation: {} };
  renderEvidence(nodes, { state: 'populated', revision: 'B', evidence });
  assert.equal(nodes.observation.hidden, false);
  assert.equal(renderEvidence(nodes, {
    state: 'populated', revision: 'C', evidence: { ...evidence, observation: 'Accepted' },
  }), 'stale');
  assert.match(nodes.status.textContent, /^Stale/);
  assert.deepEqual(nodes.observation, { textContent: '', hidden: true });
});

test('invalid state, revisions and missing observations fail closed', () => {
  for (const input of [
    null, { state: 'accepted' }, { state: 'populated', revision: 'B' },
    { state: 'populated', revision: ' ', evidence },
    { state: 'populated', revision: 'B', evidence: { revision: 'B', observation: ' ' } },
  ]) assert.equal(evidenceView(input).state, 'error');
});

test('material caveats are rendered by default alongside status, outside disclosure', () => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const withoutDisclosures = html.replace(/<details\b[^>]*>[\s\S]*?<\/details>/gi, '');
  assert.match(withoutDisclosures, /<p id="status"[^>]*>[^<]*<\/p>\s*<p id="limits">([^<]*)<\/p>/);
  const [, limits] = withoutDisclosures.match(/<p id="limits">([^<]*)<\/p>/);
  assert.match(limits, /Physical validation: Not run\./);
  assert.match(limits, /No tool execution or authorization\./);
  assert.match(limits, /only to S1 on Drawing B\./);
});
