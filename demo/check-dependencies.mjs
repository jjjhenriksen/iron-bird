// Optional: node demo/check-dependencies.mjs /absolute/path/to/playwright-core
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const width of [320, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 720 } })
    await page.goto(new URL('./dependencies.html', import.meta.url).href)
    async function key(name, id) {
      await page.keyboard.press(name)
      assert.equal(await page.evaluate(() => document.activeElement.id), id)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    }
    await key('Tab', 'claim')
    await key('Enter', 'offset')
    await key('Tab', 'utc')
    await key('Escape', 'claim')
    await key('Enter', 'offset')
    await key('Shift+Tab', 'claim')
    await key('Escape', 'claim')
    assert.equal(await page.locator('#claim').getAttribute('aria-expanded'), 'false')
    assert(await page.locator('#evidence').isHidden())
    await key('Space', 'offset')
    await key('Tab', 'utc')
    await key('Tab', 'log')
    await key('Enter', 'log')
    assert.match(await page.getByRole('status').innerText(), /Missing evidence: original run log/)
    await key('Tab', 'back')
    await key('Enter', 'claim')
    assert.equal(await page.getByRole('status').innerText(), '')
    assert.equal(await page.locator('#claim').getAttribute('aria-expanded'), 'false')
    console.log(browser.version(), width, 'keyboard, status and reflow passed')
    await page.close()
  }
} finally {
  await browser.close()
}
