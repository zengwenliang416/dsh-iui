import { tsImport } from 'tsx/esm/api'
import { chromium } from 'playwright'
import { cardHostScript, cardPage } from './scripts/card-page.mjs'
const { BLOCK_GUIDES } = await tsImport('./src/prompt.ts', import.meta.url)
const host = await cardHostScript()
const browser = await chromium.launch()
for (const mode of ['light', 'dark']) for (const [type, component, act] of [['steps', 'accordion', 'focus-last'], ['sections', 'accordion', 'focus-last'], ['gallery', 'carousel', 'focus-button']]) {
  const page = await browser.newPage({ viewport: { width: 820, height: 900 }, deviceScaleFactor: 2 })
  await page.setContent(cardPage(host, [{ spec: { blocks: [BLOCK_GUIDES[type].example] }, placements: [{ component, source: 'rules' }] }], mode))
  const iframe = page.locator('iframe')
  const frame = await (await iframe.elementHandle()).contentFrame()
  await frame.waitForFunction(() => { const r = document.getElementById('root'); return r.childElementCount > 0 && innerHeight === Math.ceil(r.getBoundingClientRect().height) }, undefined, { polling: 100 })
  const shots = {}
  for (const tall of [false, true]) {
    if (tall) await iframe.evaluate(el => { el.style.height = `${el.getBoundingClientRect().height + 12}px` })
    await page.keyboard.press('Tab')
    const sel = act === 'focus-last' ? 'button' : 'button'
    const buttons = frame.locator(sel)
    const n = await buttons.count()
    await buttons.nth(n - 1).focus()
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab')
    await page.waitForTimeout(300)
    shots[tall] = await iframe.screenshot()
  }
  const { PNG } = await import('pngjs').catch(() => ({ PNG: null }))
  const fs = await import('node:fs')
  fs.writeFileSync(`/tmp/t261210-proto/f2-${type}-${mode}-focus-reported.png`, shots.false)
  fs.writeFileSync(`/tmp/t261210-proto/f2-${type}-${mode}-focus-tall.png`, shots.true)
  await page.close()
}
await browser.close()
