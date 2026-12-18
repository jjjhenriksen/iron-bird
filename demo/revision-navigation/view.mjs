import { readingFor } from './reading.mjs'
import { root, forkHistory, restore } from './fork.mjs'
import { navigationHref, resolveNavigation, views } from './navigation.mjs'

const records = [
  { projectId: 'retry-bench', revision: 'A1', authoring: root.text,
    checkride: 'Collecting seals · 1 of 2 received.',
    replay: 'Transient replay · 19:04 +00:00 · synthetic runner · Normal path: 182 ms. Retry not run. No acceptance recorded.' },
  { projectId: 'retry-bench', revision: 'A2', authoring: 'Draft: separate retry latency limit.',
    checkride: 'Collecting seals · 0 of 2 received.',
    replay: 'Transient replay · No supplied events for A2.' },
  { projectId: 'retry-bench-partial', revision: 'A2', authoring: 'Draft: recovered A2 only.',
    checkride: 'Collecting seals · 0 of 2 received.',
    replay: 'Transient replay · No supplied events for recovered A2.' },
]

const key = 'iron-bird:retry-bench:A1-fork:v1'
let saved
try {
  saved = sessionStorage.getItem(key)
  if (saved !== null) records.push(restore(saved))
} catch {
  saved = undefined
}

const state = resolveNavigation(location.search, records)
const byId = id => document.getElementById(id)

function addLink(parent, name, href, current) {
  const link = document.createElement('a')
  link.textContent = name
  link.href = href
  if (current) link.setAttribute('aria-current', 'page')
  byId(parent).append(link)
}

for (const [view, label] of Object.entries(views)) {
  addLink('views', label, navigationHref(state, view), state.view === view)
}
for (const record of records.filter(record => record.projectId === (state.projectId ?? 'retry-bench'))) {
  addLink('revisions', 'Open ' + record.revision, navigationHref(record, state.view ?? 'authoring'),
    state.record === record)
}

const title = views[state.view] ?? 'Select a suite view'
document.title = title + ' · ' + (state.revision ?? 'Unpinned') + ' · Iron Bird'
byId('heading').textContent = title
byId('context').textContent =
  'Synthetic · Project: ' + (state.projectId ?? 'Unspecified') + ' · Revision: ' + (state.revision ?? 'Unspecified')
byId('record').textContent = !state.record
  ? 'Revision unresolved. No record shown. Choose a revision explicitly; no fallback was applied.'
  : !state.view ? 'Choose Authoring, Checkride, Black Box or Proof.'
  : state.view === 'proof' ? 'No reading for this revision.' : state.record[state.view]

const reading = readingFor(state)
if (reading) {
  const button = byId('inspect')
  const dialog = document.querySelector('dialog')
  byId('record').textContent = (state.view === 'replay' ? state.record.replay + ' ' : '') + reading.summary
  byId('reading').textContent = reading.title
  byId('details').textContent = reading.details
  button.hidden = false
  button.onclick = () => dialog.showModal()
}

if (state.projectId === root.projectId && saved === undefined) {
  byId('notice').textContent = 'Fork unavailable. Check tab storage or use a fresh tab.'
}
if (state.record === records[0] && state.view === 'authoring' && saved === null) {
  byId('fork').hidden = false
  byId('fork').onsubmit = event => {
    event.preventDefault()
    try {
      if (sessionStorage.getItem(key) !== null) {
        byId('notice').textContent = 'A fork already exists. Reload to open it.'
        return
      }
      const history = forkHistory(byId('limit').value)
      sessionStorage.setItem(key, history)
      location.assign(navigationHref(restore(history), 'authoring'))
    } catch {
      byId('notice').textContent = 'Could not open B2. Check tab storage and reload.'
    }
  }
}

// Separate, already disclosed examples. Never fetch findings on initial load.
if (state.view === 'checkride' && state.record === records[0]) {
  const panel = document.createElement('section')
  panel.className = 'surface'
  panel.setAttribute('aria-label', 'Decision timeline')
  document.querySelector('main').append(panel)
  for (const [mode, label] of [['complete', 'Open disclosed example'], ['missing', 'Open example without rerun']]) {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = async () => {
      try {
        const { showTimeline } = await import('./timeline.mjs')
        showTimeline(panel, mode)
        byId('record').textContent = 'Separate disclosed example. Reload to return to collection.'
      } catch {
        byId('notice').textContent = 'Timeline unavailable. Reload to retry.'
      }
    }
    panel.append(button, document.createElement('br'), document.createElement('br'))
  }
}
