// Render every candidate component of every block type, one card each, through the production card frame and screenshot them.
// Usage: node scripts/gallery.mjs [out-dir] [light|dark]
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { tsImport } from 'tsx/esm/api'
import { cardHostScript, cardPage, launchBrowser } from './card-page.mjs'

const out = resolve(process.argv[2] ?? '/tmp/iui-gallery')
const mode = process.argv[3] ?? 'light'
const { BLOCK_GUIDES } = await tsImport('../src/prompt.ts', import.meta.url)
const { COMPONENTS } = await tsImport('../src/catalog/spec.ts', import.meta.url)
const variants = Object.entries(COMPONENTS).flatMap(([type, components]) => Object.keys(components).map(component => ({ type, component, label: `${type} → ${component}` })))
const cards = variants.map(({ type, component, label }) => ({
  spec: { blocks: [{ type: 'tags', tags: [{ label, tone: 'info' }] }, BLOCK_GUIDES[type].example] },
  placements: [{ component: 'badges', source: 'rules' }, { component, source: 'rules' }],
}))
mkdirSync(out, { recursive: true })
const file = `${out}/gallery-${mode}.html`
writeFileSync(file, cardPage(await cardHostScript(), cards, mode))
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 820, height: 900 } })
const errors = []
page.on('console', message => { if (message.type() === 'error') errors.push(message.text().slice(0, 300)) })
page.on('pageerror', error => { errors.push(String(error).slice(0, 300)) })
await page.goto(`file://${file}`)
const frames = page.locator('iframe')
const missing = []
for (const [index, { label }] of variants.entries()) {
  try {
    const element = await frames.nth(index).elementHandle()
    await element.scrollIntoViewIfNeeded()
    const frame = await element.contentFrame()
    await frame.getByText(label, { exact: true }).waitFor({ timeout: 30_000 })
    await frame.waitForFunction(() => {
      const root = document.getElementById('root')
      return innerHeight === Math.max(Math.ceil(root.getBoundingClientRect().height), root.scrollHeight)
    }, undefined, { polling: 100, timeout: 30_000 })
  } catch (error) {
    missing.push(`${label}: ${String(error).split('\n')[0]}`)
  }
}
await page.setViewportSize({ width: 820, height: await page.evaluate(() => document.documentElement.scrollHeight) })
for (const element of await frames.elementHandles()) await (await element.contentFrame()).waitForFunction(() => new Promise(requestAnimationFrame).then(() => true))
await page.screenshot({ path: `${out}/gallery-${mode}.png` })
console.log(JSON.stringify({ variants: variants.length, frames: await frames.count(), errors, missing }, null, 1))
await browser.close()
