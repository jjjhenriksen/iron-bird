// Optional: node demo/check-dissent.mjs /absolute/path/to/playwright-core
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { dissentPage } from './dissent.mjs'

const { chromium } = createRequire(import.meta.url)(process.argv[2] || 'playwright-core')
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const width of [320, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 720 } })
    for (const stage of ['sealed', 'revealed']) {
      const html = dissentPage(stage)
      await page.setContent(html)
      if (stage === 'sealed') {
        assert.doesNotMatch(html, /March|UTC|next-day|Dissent|Finding/i)
        assert.equal(await page.locator('section').innerText(), '2 of 2 reviews sealed')
      } else {
        assert.deepEqual(await page.locator('h2').allInnerTexts(), ['Finding', 'Dissent'])
        const reasons = page.locator('article p')
        assert.match(await reasons.nth(0).innerText(), /March 15 in UTC/)
        assert.match(await reasons.nth(1).innerText(), /March 14 locally/)
        for (const p of await reasons.all()) {
          assert(await p.isVisible())
          assert(await p.evaluate(el => el.scrollHeight <= el.clientHeight))
        }
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      console.log(browser.version(), width, stage, 'passed')
    }
    await page.close()
  }
} finally {
  await browser.close()
}
