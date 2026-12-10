import { tsImport } from 'tsx/esm/api'
import { chromium } from 'playwright'
import { cardHostScript, cardPage } from './scripts/card-page.mjs'
const { BLOCK_GUIDES } = await tsImport('./src/prompt.ts', import.meta.url)
const host = await cardHostScript()
const browser = await chromium.launch()
for (const [type, component] of [['steps', 'accordion'], ['gallery', 'carousel']]) {
  const page = await browser.newPage({ viewport: { width: 820, height: 900 }, deviceScaleFactor: 2 })
  await page.setContent(cardPage(host, [{ spec: { blocks: [BLOCK_GUIDES[type].example] }, placements: [{ component, source: 'rules' }] }], 'light'))
  const iframe = page.locator('iframe')
  const frame = await (await iframe.elementHandle()).contentFrame()
  await frame.waitForFunction(() => { const r = document.getElementById('root'); return r.childElementCount > 0 && innerHeight === Math.ceil(r.getBoundingClientRect().height) }, undefined, { polling: 100 })
  await page.waitForTimeout(300)
  await iframe.screenshot({ path: `/tmp/t261210-proto/f2-${type}-reported.png` })
  const extra = await frame.evaluate(() => { const r = document.getElementById('root'); return r.scrollHeight })
  await iframe.evaluate((el, h) => { el.style.height = `${h + 10}px` }, extra)
  await page.waitForTimeout(300)
  await iframe.screenshot({ path: `/tmp/t261210-proto/f2-${type}-tall.png` })
  const info = await frame.evaluate(() => {
    const root = document.getElementById('root')
    const rb = root.getBoundingClientRect().bottom
    const hits = []
    for (const el of root.querySelectorAll('*')) {
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      const ext = r.bottom + parseFloat(cs.marginBottom || '0')
      const sh = el.scrollHeight > el.clientHeight && cs.overflowY === 'visible' ? el.getBoundingClientRect().top + el.scrollHeight : 0
      if (ext > rb + 0.4 || sh > rb + 0.4 || (cs.outlineStyle !== 'none' && r.bottom + parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset) > rb) || cs.boxShadow !== 'none') hits.push({ tag: el.tagName, cls: String(el.className).slice(0, 40), bottom: r.bottom, marginBottom: cs.marginBottom, sh, boxShadow: cs.boxShadow.slice(0, 60), outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineOffset}` })
    }
    return { rootBottom: rb, hits: hits.slice(0, 8) }
  })
  console.log(type, JSON.stringify(info))
  await page.close()
}
await browser.close()
