import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const [playwright, executablePath] = process.argv.slice(2)
if (!playwright || !executablePath) throw Error('Supply the installed Playwright entry and Chromium binary')
const { chromium } = await import(pathToFileURL(resolve(playwright)))
const browser = await chromium.launch({ executablePath, headless: true })
try {
  const page = await browser.newPage({ offline: true })
  await page.route(/^https?:/, route => route.abort())
  const fixture = new URL('../docs/brand-kit/index.html', import.meta.url).href
  await page.goto(fixture)
  const names = ['Identity', 'Review Board', 'Proof', 'Black Box', 'Conversation']
  const nav = page.getByRole('navigation', { name: 'Specimens', exact: true })
  async function checkTabs() {
    assert.equal(await nav.getByRole('link').count(), names.length)
    for (const name of names) {
      await page.keyboard.press('Tab')
      const link = nav.getByRole('link', { name, exact: true })
      assert.equal(await link.count(), 1, 'Missing accessible link: ' + name)
      assert.equal(await link.evaluate(el => el === document.activeElement), true, 'Tab missed ' + name)
    }
  }
  async function checkConversationDestination() {
    await checkTabs()
    await page.keyboard.press('Enter')
    await page.waitForURL(url => url.hash === '#voice')
    assert.equal(new URL(page.url()).hash, '#voice')
    const section = page.locator('section#voice:target')
    assert.equal(await section.count(), 1, 'Missing Conversation fragment target')
    const heading = section.getByRole('heading', { name: 'Conversation', exact: true })
    assert.equal(await heading.count(), 1, 'Missing Conversation heading inside fragment target')
    assert.equal(await heading.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 &&
        rect.right > 0 && rect.bottom > 0 && rect.left < innerWidth && rect.top < innerHeight
    }), true, 'Conversation heading did not intersect the viewport')
  }
  await checkConversationDestination()
  await page.goto(fixture)
  await page.locator('section#voice').evaluate(el => el.removeAttribute('id'))
  await assert.rejects(checkConversationDestination(), /Missing Conversation fragment target/)
  assert.equal(new URL(page.url()).hash, '#voice', 'Missing-ID control must still set the hash')
  await page.goto(fixture)
  await nav.getByRole('link', { name: 'Identity', exact: true })
    .evaluate(el => { el.tabIndex = -1 })
  await assert.rejects(checkTabs(), /Tab missed Identity/)
  await page.goto(fixture)
  await nav.getByRole('link', { name: 'Identity', exact: true })
    .evaluate(el => el.setAttribute('aria-label', 'Wrong name'))
  await assert.rejects(checkTabs(), /Missing accessible link: Identity/)
  console.log('Specimen keyboard order, accessible names, Enter destination and all three negative controls passed; no screen reader tested')
} finally {
  await browser.close()
}
