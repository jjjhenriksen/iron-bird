import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright-core')
const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
const origin = 'http://localhost'
const modules = ['/packs/rubric.mjs', '/packs/mastery.mjs', '/packs/hint.mjs']

// Only the test form and synthetic grading inputs are supplied by the harness.
async function visit(storageState, history, answer, { unlock = false, expected, pauseAfterHint = false } = {}) {
  const context = await browser.newContext({ storageState, serviceWorkers: 'block' })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin) return route.abort()
      if (modules.includes(url.pathname)) return route.fulfill({
        path: '.' + url.pathname, contentType: 'text/javascript'
      })
      if (url.pathname !== '/') return route.abort()
      return route.fulfill({ contentType: 'text/html', body:
        '<label>Upper bound <input></label><button>Hint</button><p></p><output></output>' })
    })
    await page.goto(origin)
    const prior = await page.evaluate(async () => {
      const { createExercise } = await import('/packs/rubric.mjs')
      const { transferRecord } = await import('/packs/mastery.mjs')
      const { benchHint } = await import('/packs/hint.mjs')
      const rows = JSON.parse(localStorage.getItem('rows') ?? '[]')
      const skill = 'measurement-uncertainty'
      const report = () => transferRecord('demo', skill, rows)
      const cases = [['bore', 10, 2], ['load', 50, 4], ['temperature', -7, 3]]
      const index = rows.length
      const summary = report()
      document.querySelector('output').textContent = summary.mastered ? 'Unlocked' : 'Locked'
      if (summary.mastered) {
        document.querySelector('label').remove()
        document.querySelector('button').remove()
      } else {
        // Keep first exposures in order. A later pass clears a practice
        // target, not the transfer record of its first exposure.
        const pending = new Set()
        for (const row of rows) {
          pending.delete(row.family)
          if (row.status === 'failed') pending.add(row.family)
        }
        const target = index >= cases.length ? [...pending].at(-1) : undefined
        const [family, reading, uncertainty] =
          cases.find(([name]) => name === target) ?? cases[index % cases.length]
        const unseen = !rows.some(row => row.family === family)
        const id = unseen ? family : family + '-' + index
        const teacher = {}
        const bench = createExercise('bench', teacher)
        bench.publish(teacher, [skill])
        if (index) bench.publish(teacher, [skill])
        const attempt = bench.start('demo', id)
        const button = document.querySelector('button')
        const input = document.querySelector('input')
        input.before(family + ': ' + reading + ' ± ' + uncertainty + ' ')
        button.onclick = () => {
          localStorage.setItem('hintedAttempt', id)
          document.querySelector('p').textContent = benchHint(attempt, { reading }).question
        }
        input.onkeydown = event => {
          if (event.key !== 'Enter' || input.disabled) return
          const answer = input.value.trim()
          if (!answer) return
          input.disabled = button.disabled = true
          // All three bounds are small integers. Reject nonzero fractional
          // digits before converting, even when Number would round them away.
          const passed = /^[+-]?\d+(?:\.0*)?$/.test(answer) &&
            Number(answer) === reading + uncertainty
          const assisted = localStorage.getItem('hintedAttempt') === id
          rows.push({ attempt, skill, family, unseen, assisted,
            evidenceId: 'result-' + id, status: passed ? 'passed' : 'failed' })
          localStorage.setItem('rows', JSON.stringify(rows))
          localStorage.removeItem('hintedAttempt')
          document.querySelector('output').textContent = report().mastered ? 'Unlocked' : 'Locked'
        }
      }
      return { rows, summary }
    })
    const count = history.length
    const credited = history.flatMap(row => row.credit ? [row.family] : [])
    const mastered = credited.length >= 2
    assert.equal(prior.rows.length, count)
    assert.equal(prior.summary.mastered, mastered)
    assert.deepEqual(prior.summary.credited.map(row => row.family), credited)
    assert.deepEqual(prior.summary.excluded.map(row => row.reasons),
      history.filter(row => !row.credit).map(row => row.reasons))
    for (const [i, row] of prior.rows.entries()) {
      assert.equal(row.family, history[i].family)
      assert.equal(row.status, history[i].status ?? 'passed')
      assert.equal(row.unseen, i < 3)
      assert.deepEqual(row.attempt.rubric, { revision: i ? 2 : 1,
        criteria: ['measurement-uncertainty'] })
    }
    const input = page.getByRole('textbox')
    const button = page.getByRole('button')
    assert.equal(await page.locator('output').textContent(), mastered ? 'Unlocked' : 'Locked')
    assert.equal(await input.count(), mastered ? 0 : 1)
    assert.equal(await button.count(), mastered ? 0 : 1)
    if (!mastered) {
      assert.ok(await input.isEditable())
      assert.ok(await button.isEnabled())
      assert.equal(await page.locator('label').textContent(),
        'Upper bound ' + (expected ?? ['bore: 10 ± 2 ', 'load: 50 ± 4 ', 'temperature: -7 ± 3 '][count % 3]))
    }
    const excluded = prior.summary.excluded.map(({ family, attemptId, reasons }) =>
      family + ' (' + attemptId + '): ' + reasons.join(', '))
    assert.deepEqual(excluded, history.flatMap((row, i) => row.credit ? [] :
      [row.family + ' (' + prior.rows[i].attempt.attemptId + '): ' + row.reasons.join(', ')]))
    console.log('Restored attempts:', prior.rows.length, 'mastered:', prior.summary.mastered,
      'credits:', prior.summary.credited.map(row => row.family), 'excluded:', excluded.join('; ') || 'none')
    if (answer === undefined && !pauseAfterHint) return
    if (!count || pauseAfterHint) {
      await button.click()
      assert.match(await page.locator('p').textContent(), /measurement uncertainty/)
    }
    if (pauseAfterHint) return await context.storageState()
    // Accidental Enter must not consume this chance or erase a pending hint.
    if (count === 2 && answer === '-4') {
      const before = await context.storageState()
      for (const blank of ['', '   ']) {
        await input.fill(blank)
        await input.press('Enter')
        assert.ok(await input.isEditable(), 'blank Enter consumed attempt')
        assert.ok(await button.isEnabled())
        assert.deepEqual(await context.storageState(), before)
      }
    }
    await input.fill(answer)
    await input.press('Enter')
    assert.equal(await page.locator('output').textContent(), unlock ? 'Unlocked' : 'Locked')
    return await context.storageState()
  } finally { await context.close() }
}

try {
  console.log('Chrome', browser.version())
  const bore = { family: 'bore', reasons: ['assisted'] }
  const load = { family: 'load', credit: true }
  const temperature = { family: 'temperature', credit: true }
  const guided = await visit(undefined, [], '12')
  const first = await visit(guided, [bore], '54')
  // Restore between requesting help and submitting the same attempt.
  const pending = await visit(first, [bore, load], undefined, { pauseAfterHint: true })
  const helped = await visit(pending, [bore, load], '-4')
  await visit(helped, [bore, load, { family: 'temperature', reasons: ['assisted'] }])

  const signMiss = await visit(first, [bore, load], '4') // separate counterfactual branch
  const second = await visit(first, [bore, load], '-4', { unlock: true })
  await visit(second, [bore, load, temperature])

  // Three uncredited attempts, then two correct retries in familiar families.
  const failed = family => ({ family, status: 'failed', reasons: ['not passed'] })
  const repeated = family => ({ family, reasons: ['previously seen'] })
  // Number conversion alone rounds this wrong bound to the correct integer.
  const rounded = await visit(first, [bore, load], '-4.0000000000000001')
  await visit(rounded, [bore, load, failed('temperature')], undefined,
    { expected: 'temperature: -7 ± 3 ' })
  const equivalent = await visit(first, [bore, load], '-4.00', { unlock: true })
  await visit(equivalent, [bore, load, temperature])

  const missed = await visit(guided, [bore], '50')
  const retryLoad = { expected: 'load: 50 ± 4 ' }
  const retryTemperature = { expected: 'temperature: -7 ± 3 ' }

  // Same length and credit count, different failed family.
  const loadMiss = await visit(missed, [bore, failed('load')], '-4')
  await visit(loadMiss, [bore, failed('load'), temperature], '54', retryLoad)
  await visit(signMiss, [bore, load, failed('temperature')], '-4', retryTemperature)

  // Resolve the newest miss first, then the older one. Neither earns credit.
  const locked = await visit(missed, [bore, failed('load')], '4')
  const history = [bore, failed('load'), failed('temperature')]
  const retry = await visit(locked, history, '-4', retryTemperature)
  const again = await visit(retry, [...history, repeated('temperature')], '54', retryLoad)
  await visit(again, [...history, repeated('temperature'), repeated('load')])
  await visit(undefined, [])
} finally { await browser.close() }
