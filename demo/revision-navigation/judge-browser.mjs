// Optional offline check: run from the repository root with Chrome and playwright-core.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright-core')
const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
try {
  const page = await browser.newPage({
    serviceWorkers: 'block', viewport: { width: 320, height: 640 }
  })
  page.setDefaultTimeout(5000)
  const origin = 'http://offline.invalid'
  const dir = '/demo/revision-navigation/'
  const assets = [dir + 'judge.html', '/docs/brand-kit/tokens.css',
    '/docs/brand-kit/kit.css', '/docs/brand-kit/assets/bird-reverse.svg']
  let missing = true
  const responses = []
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === dir + 'judge.mjs') {
      return missing ? route.fulfill({ status: 404, body: '' })
        : route.fulfill({ path: '.' + url.pathname, contentType: 'text/javascript' })
    }
    if (!assets.includes(url.pathname)) return route.abort()
    return route.fulfill({ path: '.' + url.pathname })
  })
  page.on('response', response => {
    if (response.url() === origin + dir + 'judge.mjs') responses.push(response.status())
  })
  const status = page.getByRole('status')
  const events = page.locator('#events')
  await page.goto(origin + dir + 'judge.html')
  await status.getByRole('heading', { name: /could not load.*reload/i }).waitFor()
  assert.deepEqual(responses, [404])
  assert.equal(await page.getByRole('button').count(), 0)
  assert.equal(await events.innerText(), '')
  console.log(browser.version(), await status.innerText())
  assert.match(await status.innerText(), /could not load.*reload/is)

  missing = false
  await page.reload()
  await status.getByRole('heading', { name: 'Not run', exact: true }).waitFor()
  assert.deepEqual(responses, [404, 200])
  assert.equal(await events.innerText(), '')
  assert.ok(await page.getByRole('button', { name: 'Replay' }).isDisabled())
  await page.getByRole('button', { name: 'Check S1' }).press('Enter')
  assert.match(await events.innerText(), /S1 · Comparison allowed.*by 10 µm\./)
  console.log('Restored: Not run, Replay disabled;', await events.innerText())
} finally {
  await browser.close()
}
