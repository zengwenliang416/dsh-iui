import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { cardHostScript, cardPage } from '../scripts/card-page.mjs'
import type { CardState } from '../src/catalog/protocol.ts'

declare global {
  interface Window { opened: string[]; states: CardState[] }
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

async function show(shown: ReturnType<typeof card>, viewport = { width: 800, height: 900 }, language = 'en') {
  page = await browser.newPage({ viewport })
  page.setDefaultTimeout(5_000)
  await page.setContent(cardPage(hostScript, [shown], 'light', 760, language))
  await page.evaluate(() => {
    window.opened = []
    window.states = []
    window.addEventListener('message', (event: MessageEvent<{ kind?: string; state: CardState } | null>) => {
      if (event.data?.kind === 'dsh-iui:state') window.states.push(event.data.state)
    })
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

  const quiz = {
    type: 'choice', prompt: 'Which level holds block 261?', correct: 'single',
    options: [{ id: 'direct', label: 'Direct', detail: 'Direct entries end at block 4.' }, { id: 'single', label: 'Single indirect', detail: 'Block 261 starts the second indirect block.' }],
  }

  it('reports a choice made in segments with the arrow, Home, and End keys and marks the verdict and the correct option beside the explanation', async () => {
    const frame = await show(card([quiz], ['segmented']))
    const group = frame.getByRole('radiogroup', { name: 'Which level holds block 261?' })
    const direct = group.getByRole('radio', { name: 'Direct', exact: true })
    const single = group.getByRole('radio', { name: 'Single indirect' })
    await direct.check()
    await frame.getByText('Not quite').waitFor()
    await frame.getByText('Direct entries end at block 4.').waitFor()
    await frame.getByText('Correct answer Single indirect', { exact: true }).waitFor()
    await frame.getByText('Block 261 starts the second indirect block.').waitFor()
    await direct.press('ArrowRight')
    await frame.getByText('Correct', { exact: true }).waitFor()
    expect(await frame.getByText('Correct answer').count()).toBe(0)
    expect(await single.isChecked()).toBe(true)
    expect(await page.evaluate(() => window.states.at(-1)?.selections)).toEqual({ 0: 'single' })
    await single.press('Home')
    await frame.getByText('Not quite').waitFor()
    expect(await direct.isChecked()).toBe(true)
    expect(await page.evaluate(() => window.states.at(-1)?.selections)).toEqual({ 0: 'direct' })
    await direct.press('End')
    await frame.getByText('Correct', { exact: true }).waitFor()
    expect(await page.evaluate(() => window.states.at(-1)?.selections)).toEqual({ 0: 'single' })
  })

  it('shows checklist progress beside the title and keeps the count as the list description', async () => {
    const frame = await show(card([{
      type: 'checklist', title: 'Before the exam', items: [{ id: 'units', label: 'Check units' }, { id: 'total', label: 'Recompute the total' }],
    }], ['checkbox-list']))
    await frame.getByText('0 / 2 done').waitFor()
    await frame.getByRole('checkbox', { name: 'Check units' }).check()
    await frame.getByText('1 / 2 done').waitFor()
    const list = frame.getByRole('group', { name: 'Before the exam' })
    expect(await list.evaluate(group => (group.getAttribute('aria-describedby') ?? '').split(' ').map(id => document.getElementById(id)?.textContent).join(' '))).toBe('1 / 2')
    expect(await page.evaluate(() => window.states.at(-1)?.checks)).toEqual({ 0: ['units'] })
  })

  it('ticks checklist cards from the keyboard and reports the progress', async () => {
    const frame = await show(card([{
      type: 'checklist', title: 'Before the exam', items: [{ id: 'units', label: 'Check units' }, { id: 'total', label: 'Recompute the total', detail: 'Multiply sessions by length.' }],
    }], ['cards']))
    await frame.getByText('0 / 2 done').waitFor()
    const units = frame.getByRole('checkbox', { name: 'Check units' })
    const total = frame.getByRole('checkbox', { name: 'Recompute the total' })
    await units.press('Space')
    await frame.getByText('1 / 2 done').waitFor()
    expect(await units.isChecked()).toBe(true)
    expect(await page.evaluate(() => window.states.at(-1)?.checks)).toEqual({ 0: ['units'] })
    await total.press('Enter')
    await frame.getByText('2 / 2 done').waitFor()
    expect(await total.isChecked()).toBe(true)
    expect(await page.evaluate(() => window.states.at(-1)?.checks)).toEqual({ 0: ['units', 'total'] })
    await units.press('Enter')
    await frame.getByText('1 / 2 done').waitFor()
    expect(await units.isChecked()).toBe(false)
    expect(await page.evaluate(() => window.states.at(-1)?.checks)).toEqual({ 0: ['total'] })
  })

  it('pages a carousel one named slide at a time with its buttons and the arrow keys', async () => {
    const frame = await show(card([{
      type: 'gallery', title: 'Architecture styles', items: [
        { title: 'Layered', text: 'Separates concerns.' }, { title: 'Event-driven', text: 'Reacts to events.' }, { title: 'Pipeline', text: 'Passes data along.' },
      ],
    }], ['carousel']))
    const carousel = frame.getByRole('region', { name: 'Architecture styles' })
    const shownSlide = async () => (await carousel.getByRole('group').allInnerTexts()).map(text => text.split('\n')[0])
    const previous = carousel.getByRole('button', { name: 'Scroll left' })
    const next = carousel.getByRole('button', { name: 'Scroll right' })
    const isFocused = () => carousel.evaluate(element => element.ownerDocument.activeElement === element)
    await carousel.getByRole('group', { name: 'Slide 1 of 3' }).getByText('Layered').waitFor()
    expect(await carousel.getAttribute('aria-roledescription')).toBe('carousel')
    expect(await carousel.getByRole('group', { name: 'Slide 1 of 3' }).getAttribute('aria-roledescription')).toBe('slide')
    expect(await shownSlide()).toEqual(['Layered'])
    expect(await previous.isDisabled()).toBe(true)
    await next.click()
    await carousel.getByRole('group', { name: 'Slide 2 of 3' }).getByText('Event-driven').waitFor()
    expect(await shownSlide()).toEqual(['Event-driven'])
    await next.press('ArrowRight')
    await carousel.getByRole('group', { name: 'Slide 3 of 3' }).getByText('Pipeline').waitFor()
    expect(await next.isDisabled()).toBe(true)
    expect(await isFocused()).toBe(true)
    await carousel.press('ArrowRight')
    expect(await shownSlide()).toEqual(['Pipeline'])
    await carousel.press('ArrowLeft')
    await carousel.getByRole('group', { name: 'Slide 2 of 3' }).getByText('Event-driven').waitFor()
    await previous.click()
    await carousel.getByRole('group', { name: 'Slide 1 of 3' }).getByText('Layered').waitFor()
    expect(await previous.isDisabled()).toBe(true)
    expect(await isFocused()).toBe(true)
    expect(await frame.locator('#root').evaluate(root => [...root.querySelectorAll('*')].filter(element => element.scrollWidth > element.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(element).overflowX)).length)).toBe(0)
  })

  it('restores what the reader chose, ticked, dragged, and opened after a reload', async () => {
    page = await browser.newPage({ viewport: { width: 728, height: 1600 } })
    page.setDefaultTimeout(5_000)
    const shown = card([
      { type: 'choice', prompt: 'Pick a response', correct: 'gone', options: [
        { id: 'gone', label: '410 Gone', detail: 'Permanent removal.' },
        { id: 'missing', label: '404 Not Found', detail: 'Not found.' },
      ] },
      { type: 'checklist', title: 'Before leaving', items: [{ id: 'window', label: 'Close the window' }, { id: 'keys', label: 'Take the keys' }] },
      { type: 'calculator', inputs: [{ key: 'hours', label: 'Hours', value: 2, min: 0, max: 10 }], outputs: [{ label: 'Total', formula: 'hours * 2' }] },
      { type: 'sections', sections: [{ id: 'early', label: 'Early', text: 'Early plan' }, { id: 'late', label: 'Late', text: 'Late plan' }] },
      { type: 'calendar', events: [{ date: '2026-11-09', title: 'Review' }, { date: '2026-11-12', title: 'Handoff' }] },
    ], ['option-cards', 'checkbox-list', 'sliders', 'tabs', 'calendar'])
    await page.route('http://card.test/', route => route.fulfill({ contentType: 'text/html', body: cardPage(hostScript, [shown], 'dark', 680) }))
    await page.goto('http://card.test/')
    const frame = page.frameLocator('iframe')
    await frame.getByText('410 Gone', { exact: true }).click()
    await frame.getByRole('checkbox', { name: 'Close the window' }).check()
    await frame.getByRole('button', { name: 'Late' }).click()
    await frame.getByRole('button', { name: /November 12/ }).click()
    const slider = frame.getByRole('slider', { name: 'Hours' })
    await slider.scrollIntoViewIfNeeded()
    const thumb = await slider.boundingBox()
    if (thumb === null) throw new Error('The Hours slider has no box')
    await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2)
    await page.mouse.down()
    await page.mouse.move(thumb.x + thumb.width / 2 + 150, thumb.y + thumb.height / 2, { steps: 6 })
    await page.mouse.up()
    const hours = Number(await slider.getAttribute('aria-valuenow'))
    expect(hours).toBeGreaterThan(2)
    await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('card-0') ?? '{}') as Partial<CardState>).values?.[2]?.hours)).toBe(hours)
    await page.reload()
    await frame.getByText('Permanent removal.').waitFor()
    expect(await frame.getByRole('checkbox', { name: '410 Gone' }).isChecked()).toBe(true)
    const checklist = frame.getByRole('group', { name: 'Before leaving', exact: true })
    expect(await checklist.evaluate(group => (group.getAttribute('aria-describedby') ?? '').split(' ').map(id => document.getElementById(id)?.textContent).join(' '))).toBe('1 / 2')
    expect(await checklist.getByRole('checkbox', { name: 'Close the window' }).isChecked()).toBe(true)
    await frame.getByText('1 / 2 done').waitFor()
    expect(await frame.getByRole('button', { name: 'Late' }).getAttribute('aria-current')).toBe('true')
    await frame.getByText('Late plan').waitFor()
    await frame.getByText('Handoff').waitFor()
    expect(await slider.getAttribute('aria-valuenow')).toBe(String(hours))
  })

  it('turns a comparison of few items and many attributes into one column per item', async () => {
    const frame = await show(card([{
      type: 'comparison',
      attributes: [{ key: 'price', label: 'Price', unit: 'CNY' }, { key: 'zoom', label: 'Zoom' }, { key: 'net', label: 'Network' }, { key: 'care', label: 'Service' }],
      items: [
        { name: 'Alpha', note: 'Mainland model', values: { price: 5000, zoom: '2x crop', net: 'Full', care: 'Local' } },
        { name: 'Beta', values: { price: 4800, zoom: '5x optical', net: 'Partial', care: 'None' } },
      ],
    }], ['table']))
    await expect.poll(() => frame.getByRole('columnheader').allInnerTexts()).toEqual(['Alpha\nMainland model', 'Beta'])
    await expect.poll(() => frame.getByRole('rowheader').allInnerTexts()).toEqual(['Price CNY', 'Zoom', 'Network', 'Service'])
    await expect.poll(() => frame.getByRole('row', { name: /^Zoom/ }).getByRole('cell').allInnerTexts()).toEqual(['2x crop', '5x optical'])
  })
  it('right-aligns a transposed row whose values are all numbers or ranges and left-aligns a row with text', async () => {
    const frame = await show(card([{
      type: 'comparison',
      attributes: [
        { key: 'year', label: 'First year', unit: 'CNY' }, { key: 'daily', label: 'Daily', unit: 'min' }, { key: 'clean', label: 'Cleaning', unit: 'min' },
        { key: 'learn', label: 'Learning' }, { key: 'cup', label: 'Per cup' },
      ],
      items: [
        { name: 'Capsule', values: { year: '900–1500', daily: 1, clean: 0.5, learn: 'None', cup: '1.5 (compatible) – 4 (original)' } },
        { name: 'Pour-over', values: { year: '600-900', daily: '4–6', clean: '1 ~ 2', learn: '2 weeks', cup: 3 } },
        { name: 'Espresso', values: { year: '1500—2500', daily: '8–12', clean: '3–5', learn: '1–2 months', cup: '2–3' } },
      ],
    }], ['table']))
    const alignment = (row: RegExp) => frame.getByRole('row', { name: row }).getByRole('cell').evaluateAll(cells => cells.map(cell => getComputedStyle(cell).textAlign))
    await expect.poll(() => alignment(/^First year/)).toEqual(['end', 'end', 'end'])
    expect(await alignment(/^Daily/)).toEqual(['end', 'end', 'end'])
    expect(await alignment(/^Cleaning/)).toEqual(['end', 'end', 'end'])
    expect(await alignment(/^Learning/)).toEqual(['start', 'start', 'start'])
    expect(await alignment(/^Per cup/)).toEqual(['start', 'start', 'start'])
  })

  it('groups the digits of calculator results, metrics, and comparison values in the card language and keeps their decimals', async () => {
    const frame = await show(card([
      { type: 'calculator', inputs: [{ key: 'price', label: '车价', value: 200000, min: 0, max: 500000, step: 1000, unit: '元' }], outputs: [
        { label: '贷款金额', formula: 'price * 0.7', unit: '元' },
        { label: '每月还款', formula: 'price * 0.02051145', unit: '元', decimals: 2 },
      ] },
      { type: 'metrics', metrics: [{ label: '还款总额', value: 147683, unit: '元' }, { label: '利率', value: 3.5, unit: '%' }, { label: '期数', value: 36 }] },
      { type: 'comparison', attributes: [{ key: 'price', label: '价格', unit: '元' }, { key: 'note', label: '说明' }], items: [
        { name: '甲', values: { price: 12000.5, note: '2024 款' } }, { name: '乙', values: { price: 1500, note: '现货' } },
      ] },
    ], ['sliders', 'stat-cards', 'table']), undefined, 'zh-CN')
    await frame.getByText('200,000 元').waitFor()
    await frame.getByText('140,000 元').waitFor()
    await frame.getByText('4,102.29 元').waitFor()
    await frame.getByText('147,683', { exact: true }).waitFor()
    await frame.getByText('3.5', { exact: true }).waitFor()
    await expect.poll(() => frame.locator('tbody tr').allInnerTexts()).toEqual(['甲\t12,000.5\t2024 款', '乙\t1,500\t现货'])
  })

  it('shows an untitled inline notice with its tone icon and a localized tone word for screen readers only', async () => {
    const frame = await show(card([
      { type: 'notice', tone: 'info', text: '公式按等额本息计算。' },
      { type: 'notice', tone: 'warning', title: '注意利率', text: '利率按年计。' },
    ], ['inline', 'inline']), undefined, 'zh-CN')
    const untitled = frame.getByText('公式按等额本息计算。')
    await untitled.waitFor()
    expect(await untitled.evaluate(line => line.textContent)).toBe('提示 公式按等额本息计算。')
    const word = frame.getByText('提示', { exact: true })
    expect(await word.evaluate(element => { const box = element.getBoundingClientRect(); return box.width <= 1 && box.height <= 1 })).toBe(true)
    expect(await frame.locator('#root').evaluate(root => /info|warning/i.test(root.textContent ?? ''))).toBe(false)
    await frame.getByText('注意利率', { exact: true }).waitFor()
  })

  it('names the card frame for screen readers without a title attribute that shows a hover tooltip', async () => {
    await show({ spec: { title: 'Three routes', blocks: [{ type: 'summary', text: 'A card.' }] }, placements: [{ component: 'callout', source: 'rules' }] })
    await page.frameLocator('iframe').getByText('A card.').waitFor()
    expect(await page.locator('iframe').getAttribute('title')).toBeNull()
    const session = await page.context().newCDPSession(page)
    const { nodes } = await session.send('Accessibility.getFullAXTree')
    expect(nodes.filter(node => node.role?.value === 'Iframe').map(node => node.name?.value)).toEqual(['Three routes'])
  })
})
