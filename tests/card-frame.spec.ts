import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cardHostScript, cardPage } from '../scripts/card-page.mjs'

declare global {
  interface Window { opened: string[] }
}

let hostScript: string
let browser: Browser
let page: Page

beforeAll(async () => {
  hostScript = await cardHostScript()
  browser = await chromium.launch()
}, 30_000)

afterAll(async () => {
  await browser.close()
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
  await page.setContent(cardPage(hostScript, [shown], 'light'))
  await page.evaluate(() => {
    window.opened = []
    window.open = (url) => {
      window.opened.push(String(url))
      return null
    }
  })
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

  it('keeps item names in a comparison table whose attribute keys are name and id', async () => {
    const frame = await show(card([{
      type: 'comparison',
      attributes: [{ key: 'name', label: 'Model' }, { key: 'id', label: 'Code' }, { key: 'price', label: 'Price' }],
      items: [{ name: 'Alpha', values: { name: 'VALUE-A', id: 'X', price: 1 } }, { name: 'Beta', values: { name: 'VALUE-B', id: 'Y', price: 2 } }],
    }], ['table']))
    const rows = frame.locator('tbody tr')
    await expect.poll(() => rows.allInnerTexts()).toEqual(['Alpha\tVALUE-A\tX\t1', 'Beta\tVALUE-B\tY\t2'])
  })

  it('refuses to run an inline event handler inside the card', async () => {
    const frame = await show(card([{ type: 'summary', text: 'A card.' }], ['callout']))
    await frame.getByText('A card.').waitFor()
    const outcome = await frame.locator('#root').evaluate(root => new Promise<string>((settle) => {
      document.addEventListener('securitypolicyviolation', (event) => { settle(`blocked by ${event.effectiveDirective}`) })
      Object.assign(window, { handlerRan: () => { settle('ran') } })
      root.insertAdjacentHTML('beforeend', '<img src="data:," onerror="handlerRan()">')
    }))
    expect(outcome).toBe('blocked by script-src-attr')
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

  for (const [label, last, component] of [
    ['an accordion', { type: 'steps', steps: [{ title: 'Read the inode', detail: 'Find iaddr[5] = 90.' }, { title: 'Read block 90' }, { title: 'Read block 58' }] }, 'accordion'],
    ['a carousel', { type: 'gallery', items: [{ title: 'Layered', text: 'Separates concerns.' }, { title: 'Event-driven', text: 'Reacts to events.' }] }, 'carousel'],
  ] as const) {
    it(`sizes the frame to everything laid out when the card ends with ${label}`, async () => {
      const frame = await show(card([{ type: 'summary', text: 'Before the last block.' }, last], ['callout', component]))
      await expect.poll(() => frame.locator('#root').evaluate(root => root.childElementCount > 0 && innerHeight >= root.scrollHeight)).toBe(true)
    })
  }

  it('scrolls the conversation, not the card, on a wheel over a card that fits the frame', async () => {
    const frame = await show(card([
      { type: 'steps', steps: [{ title: 'Read the inode', detail: 'Find iaddr[5] = 90.' }, { title: 'Read block 90', detail: 'Its first entry points to 58.' }] },
    ], ['accordion']))
    await page.evaluate(() => { document.body.style.paddingBottom = '3000px' })
    const root = frame.locator('#root')
    await expect.poll(() => root.evaluate(element => innerHeight === Math.max(Math.ceil(element.getBoundingClientRect().height), element.scrollHeight))).toBe(true)
    await page.locator('iframe').hover()
    await page.mouse.wheel(0, 100)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
    expect(await root.evaluate(() => scrollY)).toBe(0)
  })
})
