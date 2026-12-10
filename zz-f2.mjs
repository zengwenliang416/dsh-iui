import { tsImport } from 'tsx/esm/api'
import { chromium } from 'playwright'
import { cardHostScript, cardPage } from './scripts/card-page.mjs'
const { BLOCK_GUIDES } = await tsImport('./src/prompt.ts', import.meta.url)
const { COMPONENTS } = await tsImport('./src/catalog/spec.ts', import.meta.url)
const host = await cardHostScript()
const browser = await chromium.launch()
const out = []
for (const [type, components] of Object.entries(COMPONENTS)) for (const component of Object.keys(components)) {
  const page = await browser.newPage({ viewport: { width: 820, height: 900 } })
  await page.setContent(cardPage(host, [{ spec: { blocks: [BLOCK_GUIDES[type].example] }, placements: [{ component, source: 'rules' }] }], 'light'))
  const frame = await (await page.locator('iframe').elementHandle()).contentFrame()
  await frame.waitForFunction(() => { const r = document.getElementById('root'); return r.childElementCount > 0 && innerHeight === Math.max(40, Math.ceil(r.getBoundingClientRect().height)) }, undefined, { polling: 100, timeout: 15000 })
  await page.waitForTimeout(300)
  const m = await frame.evaluate(() => {
    const root = document.getElementById('root')
    const rootBottom = root.getBoundingClientRect().bottom
    let maxBottom = 0, culprit = ''
    for (const el of root.querySelectorAll('*')) {
      const b = el.getBoundingClientRect().bottom
      if (b > maxBottom) { maxBottom = b; culprit = `${el.tagName}.${String(el.className).slice(0, 60)}` }
    }
    return { inner: innerHeight, root: root.getBoundingClientRect().height, rootScroll: root.scrollHeight, docScroll: document.documentElement.scrollHeight, maxBottom: Math.round(maxBottom * 10) / 10, overflow: Math.round((maxBottom - rootBottom) * 10) / 10, culprit }
  })
  if (m.overflow > 0 || m.docScroll > m.inner) out.push({ variant: `${type}/${component}`, ...m })
  await page.close()
}
console.log(JSON.stringify(out, null, 1))
await browser.close()
