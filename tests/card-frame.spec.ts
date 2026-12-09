import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { build } from 'tsdown'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

declare global {
  interface Window { opened: string[] }
}

let dir: string
let hostScript: string
let browser: Browser
let page: Page

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dsh-iui-card-frame-'))
  await build({
    config: false, entry: { host: 'tests/fixtures/card-host.tsx' }, outDir: dir, format: 'iife', platform: 'browser', dts: false,
    deps: { alwaysBundle: [/./] }, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warn',
  })
  hostScript = await readFile(join(dir, 'host.iife.js'), 'utf8')
  browser = await chromium.launch()
}, 30_000)

afterAll(async () => {
  await browser.close()
  await rm(dir, { recursive: true })
}, 30_000)

afterEach(async () => {
  await page.close()
})

function card(blocks: readonly object[], components: readonly string[]) {
  return { spec: { blocks }, placements: components.map(component => ({ component, source: 'rules' })) }
}

async function show(shown: ReturnType<typeof card>, viewport = { width: 800, height: 900 }) {
  page = await browser.newPage({ viewport })
  page.setDefaultTimeout(5_000)
  await page.setContent([
    '<!doctype html><html lang="en"><body><div id="host"></div>',
    `<script type="application/json" id="card">${JSON.stringify(shown).replaceAll('<', '\\u003c')}</script>`,
    '<script>window.opened = []; window.open = (url) => { window.opened.push(String(url)); return null }</script>',
    `<script>${hostScript.replaceAll('</script', '<\\/script')}</script>`,
    '</body></html>',
  ].join(''))
  return page.frameLocator('iframe')
}

describe('card frame in Chromium', { timeout: 20_000 }, () => {
  it('keeps the other blocks visible when one block fails to render', async () => {
    const frame = await show(card([
      { type: 'summary', text: 'Before the comparison.' },
      { type: 'comparison', attributes: [{ key: 'spec', label: 'Spec' }], items: [{ name: 'Alpha', values: { spec: { cpu: 4 } } }, { name: 'Beta', values: { spec: 'eight cores' } }] },
      { type: 'summary', text: 'After the comparison.' },
    ], ['callout', 'card-grid', 'callout']))
    await frame.getByText('After the comparison.').waitFor()
    await frame.getByText('Before the comparison.').waitFor()
    await frame.getByText('This block could not be shown').waitFor()
  })

  it('opens one tab per click on a Markdown link', async () => {
    const frame = await show(card([
      { type: 'text', markdown: 'Read [the docs](https://example.com/docs) first.' },
      { type: 'sources', sources: [{ title: 'Cited', url: 'https://example.com/cited' }] },
    ], ['markdown', 'citations']))
    await frame.getByRole('link', { name: 'the docs' }).click()
    await frame.locator('a[href="https://example.com/cited"]').click()
    await page.waitForFunction(() => window.opened.includes('https://example.com/cited'))
    expect(await page.evaluate(() => window.opened)).toEqual(['https://example.com/docs', 'https://example.com/cited'])
  })

  it('lets the reader scroll to the end of a card taller than the frame limit', async () => {
    const part = (n: number) => Array.from({ length: 60 }, (_, i) => `Paragraph ${String(i + 1)} of part ${String(n)}.`).join('\n\n')
    const frame = await show(card([
      { type: 'text', markdown: part(1) },
      { type: 'text', markdown: part(2) },
      { type: 'text', markdown: part(3) },
      { type: 'text', markdown: `${part(4)}\n\nEnd of the card.` },
    ], ['markdown', 'markdown', 'markdown', 'markdown']), { width: 800, height: 4200 })
    const iframe = page.locator('iframe')
    const end = frame.getByText('End of the card.')
    await expect.poll(async () => {
      const frameBox = await iframe.boundingBox()
      if (frameBox === null) return false
      await page.mouse.move(frameBox.x + frameBox.width / 2, frameBox.y + frameBox.height / 2)
      await page.mouse.wheel(0, 1000)
      const endBox = await end.boundingBox()
      return endBox !== null && endBox.y + endBox.height <= frameBox.y + frameBox.height
    }, { timeout: 10_000 }).toBe(true)
  })

  it('scrolls the conversation, not the card, on a wheel over a card that fits the frame', async () => {
    const frame = await show(card([
      { type: 'steps', steps: [{ title: 'Read the inode', detail: 'Find iaddr[5] = 90.' }, { title: 'Read block 90', detail: 'Its first entry points to 58.' }] },
    ], ['accordion']))
    await page.evaluate(() => { document.body.style.paddingBottom = '3000px' })
    const root = frame.locator('#root')
    await expect.poll(() => root.evaluate(element => innerHeight === Math.ceil(element.getBoundingClientRect().height))).toBe(true)
    await page.locator('iframe').hover()
    await page.mouse.wheel(0, 100)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
    expect(await root.evaluate(() => scrollY)).toBe(0)
  })
})
