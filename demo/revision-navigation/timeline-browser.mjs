// Run from repository root with local Chrome and playwright-core.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
const root = 'http://offline.invalid'
const dir = '/demo/revision-navigation/'
async function exercise(mode, trap = false) {
  const page = await browser.newPage({ viewport: { width: 320, height: 256 },
    forcedColors: 'active', reducedMotion: 'reduce', serviceWorkers: 'block' })
  page.setDefaultTimeout(3000)
  const order = []
  async function tab(label) {
    await page.keyboard.press('Tab')
    const focused = page.locator(':focus')
    assert.equal(await focused.innerText(), label, 'Tab target')
    order.push(label)
    assert.ok(await focused.evaluate(el => el.matches(':focus-visible')), 'visible focus state')
    if (await focused.evaluate(el => el.closest('[aria-label="Decision timeline"]') !== null)) {
      const box = await focused.evaluate(el => {
        const rect = el.getBoundingClientRect()
        const css = getComputedStyle(el)
        const ring = parseFloat(css.outlineWidth) + parseFloat(css.outlineOffset)
        return { ring, top: rect.top, bottom: rect.bottom, height: innerHeight,
          styled: css.outlineStyle !== 'none' }
      })
      assert.ok(box.styled && box.ring > 0 && box.top >= box.ring &&
        box.bottom <= box.height - box.ring, 'clipped focus ring: ' + label + ' ' + JSON.stringify(box))
    }
  }
  const enter = () => page.keyboard.press('Enter')
  async function step(name) {
    await page.getByRole('heading', { name }).waitFor()
    assert.equal(await page.locator(':focus').innerText(), name)
  }
  try {
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== root || ![dir, '/docs/brand-kit/'].some(p => url.pathname.startsWith(p)))
        return route.abort()
      return route.fulfill({ path: '.' + url.pathname,
        ...(url.pathname.endsWith('.mjs') ? { contentType: 'text/javascript' } : {}) })
    })
    await page.goto(root + dir + 'index.html?project=retry-bench&revision=A1&view=authoring')
    // Reach Checkride and the chosen disclosure by Tab, without programmatic focus.
    async function reach(label) {
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('Tab')
        const target = await page.evaluate(() => document.activeElement.innerText)
        if (target === label) { order.push(label); return }
      }
      assert.fail('Not reachable by Tab: ' + label)
    }
    await reach('Checkride')
    await enter()
    await page.getByRole('button', { name: 'Open disclosed example' }).waitFor()
    await reach(mode === 'missing' ? 'Open example without rerun' : 'Open disclosed example')
    await enter()
    await step('1 of 4 · Objection')
    if (trap) await page.getByRole('button', { name: 'Reuse the old reading' }).evaluate(el => {
      el.addEventListener('keydown', e => { if (e.key === 'Tab') e.preventDefault() })
    })
    await tab('Next: Correction')
    await tab('Reuse the old reading')
    await enter()
    const status = page.getByRole('region', { name: 'Decision timeline' }).getByRole('status')
    assert.match(await status.innerText(), /E-182 is stale.*Keep the dissent/)
    await tab('Request a fresh measurement')
    await enter()
    assert.match(await status.innerText(), /Draft:.*Not submitted.*Dissent remains open/)
    await page.keyboard.press('Shift+Tab')
    assert.equal(await page.locator(':focus').innerText(), 'Reuse the old reading')
    await page.keyboard.press('Shift+Tab')
    assert.equal(await page.locator(':focus').innerText(), 'Next: Correction')
    await enter()
    await step('2 of 4 · Correction')
    await tab('Next: Rerun')
    await enter()
    await step('3 of 4 · Rerun')
    await tab('Next: Replay')
    await enter()
    await step('4 of 4 · Replay')
    assert.match(await page.locator('#step-detail').innerText(),
      mode === 'missing' ? /Not run.*No acceptance/ : /194 ms.*No acceptance/)
    await tab('Back: Rerun')
    await enter()
    await step('3 of 4 · Rerun')
    console.log(mode, order.join(' → '))
  } finally { await page.close() }
}
try {
  console.log('Chrome', browser.version(), '320 × 256, forced colors, reduced motion')
  await exercise('complete')
  await exercise('missing')
  await assert.rejects(exercise('complete', true),
    e => e.message.includes('Tab target') && e.actual === 'Reuse the old reading' &&
      e.expected === 'Request a fresh measurement')
  console.log('Negative control: trapped Tab detected between challenge choices')
} finally { await browser.close() }
