import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright-core')
const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
const origin = 'http://localhost'
const modules = ['/packs/rubric.mjs', '/packs/mastery.mjs', '/packs/hint.mjs']

// Only the test form and synthetic grading inputs are supplied by the harness.
async function visit(storageState, count, answer, wrong = false) {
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
      if (index < cases.length) {
        const [family, reading, uncertainty] = cases[index]
        const teacher = {}
        const bench = createExercise('bench', teacher)
        bench.publish(teacher, [skill])
        if (index) bench.publish(teacher, [skill])
        const attempt = bench.start('demo', family)
        const button = document.querySelector('button')
        const input = document.querySelector('input')
        input.before(family + ': ' + reading + ' ± ' + uncertainty + ' ')
        let assisted = false
        button.onclick = () => {
          assisted = true
          document.querySelector('p').textContent = benchHint(attempt, { reading }).question
        }
        input.onkeydown = event => {
          if (event.key !== 'Enter' || input.disabled) return
          input.disabled = button.disabled = true
          const passed = input.value.trim() && Number(input.value) === reading + uncertainty
          rows.push({ attempt, skill, family, unseen: true, assisted,
            evidenceId: 'result-' + family, status: passed ? 'passed' : 'failed' })
          localStorage.setItem('rows', JSON.stringify(rows))
          document.querySelector('output').textContent = report().mastered ? 'Unlocked' : 'Locked'
        }
      }
      return { rows, summary: report() }
    })
    assert.equal(prior.rows.length, count)
    assert.equal(prior.summary.mastered, count === 3)
    assert.deepEqual(prior.summary.credited.map(row => row.family), ['load', 'temperature'].slice(0, Math.max(0, count - 1)))
    if (count) assert.deepEqual(prior.summary.excluded[0].reasons, ['assisted'])
    for (const [i, row] of prior.rows.entries()) {
      assert.equal(row.status, 'passed')
      assert.deepEqual(row.attempt.rubric, { revision: i ? 2 : 1,
        criteria: ['measurement-uncertainty'] })
    }
    console.log('Restored attempts:', count, 'mastered:', prior.summary.mastered)
    if (answer === undefined) return
    if (!count) {
      await page.getByRole('button').click()
      assert.match(await page.locator('p').textContent(), /measurement uncertainty/)
    }
    const input = page.getByRole('textbox')
    await input.fill(answer)
    await input.press('Enter')
    assert.equal(await page.locator('output').textContent(), count === 2 && !wrong ? 'Unlocked' : 'Locked')
    return await context.storageState()
  } finally { await context.close() }
}

try {
  console.log('Chrome', browser.version())
  const guided = await visit(undefined, 0, '12')
  const first = await visit(guided, 1, '54')
  await visit(first, 2, '4', true) // separate counterfactual branch
  const second = await visit(first, 2, '-4')
  await visit(second, 3)
  await visit(undefined, 0)
} finally { await browser.close() }
