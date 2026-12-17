import { navigationHref, resolveNavigation, views } from './navigation.mjs'

const records = [
  { projectId: 'retry-bench', revision: 'A1', authoring: 'Draft: normal-path latency limit.',
    checkride: 'Collecting seals · 1 of 2 received.',
    replay: 'Transient replay · 19:04 +00:00 · synthetic runner · Normal path: 182 ms. Retry not run. No acceptance recorded.' },
  { projectId: 'retry-bench', revision: 'A2', authoring: 'Draft: separate retry latency limit.',
    checkride: 'Collecting seals · 0 of 2 received.',
    replay: 'Transient replay · No supplied events for A2.' },
  { projectId: 'retry-bench-partial', revision: 'A2', authoring: 'Draft: recovered A2 only.',
    checkride: 'Collecting seals · 0 of 2 received.',
    replay: 'Transient replay · No supplied events for recovered A2.' },
]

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
  : state.view ? state.record[state.view] : 'Choose Authoring, Checkride, or Black Box.'
