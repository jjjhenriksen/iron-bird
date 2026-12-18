import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const [playwright, executablePath] = process.argv.slice(2)
if (!playwright || !executablePath) throw Error('Supply the installed Playwright entry and Chromium binary')
const { chromium } = await import(pathToFileURL(resolve(playwright)))
const browser = await chromium.launch({ executablePath, headless: true })
try {
  const page = await browser.newPage()
  await page.route(/^https?:/, route => route.abort())
  await page.goto(new URL('../docs/brand-kit/index.html', import.meta.url).href)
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
  await checkTabs()
  await page.keyboard.press('Enter')
  assert.equal(new URL(page.url()).hash, '#voice')
  await page.reload()
  await nav.getByRole('link', { name: 'Identity', exact: true })
    .evaluate(el => { el.tabIndex = -1 })
  await assert.rejects(checkTabs(), /Tab missed Identity/)
  await page.reload()
  await nav.getByRole('link', { name: 'Identity', exact: true })
    .evaluate(el => el.setAttribute('aria-label', 'Wrong name'))
  await assert.rejects(checkTabs(), /Missing accessible link: Identity/)
  console.log('Specimen keyboard order, accessible names, Enter and negative controls passed; no screen reader tested')
} finally {
  await browser.close()
}
