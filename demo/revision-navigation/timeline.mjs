export function timeline(mode) {
  if (!['complete', 'missing'].includes(mode)) throw Error('Unknown example')
  const result = mode === 'complete' ? 'E-194 · 194 ms on the current runner.' : 'Not run.'
  return [
    ['Objection', 'Reviewer: E-182 is stale because the runner changed. Dissent: retain 182 ms as historical context only.'],
    ['Correction', 'The author withdraws the current latency claim and requests a fresh normal-path measurement. E-182 stays in the record.'],
    ['Rerun', result + ' Retry is outside this check.'],
    ['Replay', 'Black Box · E-182 disputed → claim withdrawn → normal path: ' + result +
      ' No acceptance recorded. ' + (mode === 'complete' ? 'Review uncertainty before deciding.' : 'Request the missing measurement.')],
  ]
}

export function showTimeline(panel, mode) {
  const steps = timeline(mode)
  const context = document.createElement('p')
  context.className = 'meta'
  context.textContent = 'Synthetic replay · Not live · retry-bench A1 · Disclosed example · 2 of 2 seals'
  const title = document.createElement('h2')
  title.tabIndex = -1
  title.setAttribute('aria-describedby', 'step-detail')
  const detail = document.createElement('p')
  detail.id = 'step-detail'
  const nav = document.createElement('nav')
  nav.setAttribute('aria-label', 'Decision steps')
  const practice = document.createElement('section')
  const question = document.createElement('h3')
  question.textContent = 'Challenge practice: what would test E-182 on this runner?'
  const status = document.createElement('p')
  status.setAttribute('role', 'status')
  practice.append(question)
  for (const choice of ['Reuse the old reading', 'Request a fresh measurement']) {
    const button = document.createElement('button')
    button.textContent = choice
    button.onclick = () => { status.textContent = challengeDraft(choice) }
    button.style.marginBottom = 'var(--ib-s3)'
    button.style.display = 'block'
    practice.append(button)
  }
  practice.append(status)
  panel.replaceChildren(context, title, detail, nav, practice)

  function open(index) {
    const [name, description] = steps[index]
    practice.hidden = index !== 0
    title.textContent = (index + 1) + ' of 4 · ' + name
    detail.textContent = description
    nav.replaceChildren()
    for (const target of [index + 1, index - 1]) {
      if (!steps[target]) continue
      const button = document.createElement('button')
      button.textContent = (target > index ? 'Next: ' : 'Back: ') + steps[target][0]
      button.onclick = () => open(target)
      nav.append(button)
    }
    title.focus({ preventScroll: true })
    title.scrollIntoView({ block: 'center' })
  }
  open(0)
}

export function challengeDraft(choice) {
  if (choice === 'Reuse the old reading')
    return 'E-182 is stale. The runner changed. Keep the dissent and choose a new check.'
  if (choice === 'Request a fresh measurement')
    return 'Draft: dispute E-182 and request a normal-path measurement on this runner. Not submitted. Dissent remains open.'
  throw Error('Unknown evidence choice')
}
