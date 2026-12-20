import { renderEvidence } from './controls.mjs';

const form = document.querySelector('form');
const scenario = document.querySelector('#scenario');
const status = document.querySelector('#status');
const observation = document.querySelector('#observation');
form.addEventListener('submit', (event) => {
  event.preventDefault();
  const stale = scenario.value === 'stale';
  renderEvidence({ status, observation }, {
    state: stale ? 'populated' : scenario.value,
    revision: 'B',
    evidence: { revision: stale ? 'A' : 'B', observation: 'S1 bore interval: 10.01–10.07 mm.' },
  });
});
