// Render every candidate component of every block type, one card each, through the production card frame and screenshot them:
// the whole gallery as one image and each variant as its own. The report lists, per variant, text and leaf elements that stick
// out past the card, text clipped by its container, what scrolls sideways, and text cut off with an ellipsis.
// Usage: node scripts/gallery.mjs [out-dir] [light|dark] [column-width] [long]
// `long` appends a long Chinese and English tail to every displayed string, to check wrapping in narrow columns.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { tsImport } from 'tsx/esm/api'
import { cardHostScript, cardPage, launchBrowser } from './card-page.mjs'

const out = resolve(process.argv[2] ?? '/tmp/iui-gallery')
const mode = process.argv[3] ?? 'light'
const width = Number(process.argv[4] ?? 680)
const long = process.argv[5] === 'long'
const { BLOCK_GUIDES } = await tsImport('../src/prompt.ts', import.meta.url)
const { COMPONENTS } = await tsImport('../src/catalog/spec.ts', import.meta.url)

const TAIL = '，这里故意写得很长，看窄栏里的折行和对齐是否还整齐 with an unbreakable token supercalifragilisticexpialidocious'
const DISPLAYED = new Set(['title', 'text', 'label', 'name', 'note', 'detail', 'prompt', 'question', 'answer', 'term', 'definition', 'action', 'markdown', 'role', 'source', 'highlights', 'values'])
function lengthen(value, field) {
  if (Array.isArray(value)) return value.map(entry => lengthen(entry, field))
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, lengthen(entry, field === 'values' ? 'values' : key)]))
  }
  if (typeof value !== 'string') return value
  if (field === 'code') return `${value}\n${'long_identifier_'.repeat(8)}= ${value}`
  return DISPLAYED.has(field) ? value + TAIL : value
}

const variants = Object.entries(COMPONENTS).flatMap(([type, components]) => Object.keys(components).map(component => ({ type, component, label: `${type} → ${component}` })))
const cards = variants.map(({ type, component, label }) => ({
  spec: { blocks: [{ type: 'tags', tags: [{ label, tone: 'info' }] }, long ? lengthen(BLOCK_GUIDES[type].example) : BLOCK_GUIDES[type].example] },
  placements: [{ component: 'badges', source: 'rules' }, { component, source: 'rules' }],
}))
const name = `gallery-${mode}-${String(width)}${long ? '-long' : ''}`
mkdirSync(`${out}/${name}`, { recursive: true })
const file = `${out}/${name}.html`
writeFileSync(file, cardPage(await cardHostScript(), cards, mode, width))
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: width + 48, height: 900 } })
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
      const isEntering = document.getAnimations().some(animation => animation.effect?.target?.parentElement?.classList.contains('iui-card'))
      return !isEntering && innerHeight === Math.max(Math.ceil(root.getBoundingClientRect().height), root.scrollHeight)
    }, undefined, { polling: 100, timeout: 30_000 })
  } catch (error) {
    missing.push(`${label}: ${String(error).split('\n')[0]}`)
  }
}
await page.setViewportSize({ width: width + 48, height: await page.evaluate(() => document.documentElement.scrollHeight) })
for (const element of await frames.elementHandles()) await (await element.contentFrame()).waitForFunction(() => new Promise(requestAnimationFrame).then(() => true))
await page.screenshot({ path: `${out}/${name}.png` })
const layout = []
for (const [index, { type, component, label }] of variants.entries()) {
  const element = await frames.nth(index).elementHandle()
  await element.screenshot({ path: `${out}/${name}/${type}--${component}.png` })
  const found = await (await element.contentFrame()).evaluate(() => {
    const edge = document.documentElement.clientWidth + 0.5
    const describe = element => `${element.tagName.toLowerCase()}${element.className && typeof element.className === 'string' ? `.${element.className.trim().split(/\s+/)[0]}` : ''} "${(element.textContent ?? '').trim().slice(0, 40)}"`
    const scrolls = element => ['auto', 'scroll'].includes(getComputedStyle(element).overflowX)
    const all = [...document.querySelectorAll('#root *')]
    const inScroller = element => { for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) if (scrolls(parent)) return true; return false }
    const forScreenReaders = (element) => {
      for (let node = element; node !== null; node = node.parentElement) {
        const style = getComputedStyle(node)
        const rect = node.getBoundingClientRect()
        if (style.clip !== 'auto' || style.clipPath !== 'none' || (rect.width <= 1 && rect.height <= 1 && style.overflow !== 'visible')) return true
      }
      return false
    }
    const shown = element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !forScreenReaders(element)
    const texts = []
    for (const walker = document.createTreeWalker(document.getElementById('root'), NodeFilter.SHOW_TEXT); walker.nextNode();) {
      if (walker.currentNode.textContent.trim() !== '') texts.push(walker.currentNode)
    }
    const box = (node) => {
      const range = document.createRange()
      range.selectNodeContents(node)
      return range.getBoundingClientRect()
    }
    const textOver = texts.filter(node => box(node).right > edge && shown(node.parentElement) && !inScroller(node.parentElement)).map(node => node.parentElement)
    const clips = element => ['hidden', 'clip'].includes(getComputedStyle(element).overflowX)
    const clipped = texts.filter((node) => {
      const text = box(node)
      for (let parent = node.parentElement; parent !== null; parent = parent.parentElement) {
        if (scrolls(parent)) return false
        if (clips(parent) && getComputedStyle(parent).textOverflow !== 'ellipsis') {
          const area = parent.getBoundingClientRect()
          if (text.right > area.right + 0.5 || text.left < area.left - 0.5) return shown(node.parentElement)
        }
      }
      return false
    }).map(node => node.parentElement)
    const leafOver = all.filter(element => element.childElementCount === 0 && element.getBoundingClientRect().width > 0 && element.getBoundingClientRect().right > edge && shown(element) && !inScroller(element))
    return {
      overflow: [...new Set([...textOver, ...leafOver])].map(describe),
      scrollers: all.filter(element => scrolls(element) && element.scrollWidth > element.clientWidth + 1).map(describe),
      clipped: [...new Set(clipped)].map(describe),
      truncated: all.filter(element => getComputedStyle(element).textOverflow === 'ellipsis' && element.scrollWidth > element.clientWidth + 1 && shown(element)).map(describe),
    }
  })
  if (Object.values(found).some(list => list.length > 0)) layout.push({ label, ...found })
}
console.log(JSON.stringify({ variants: variants.length, frames: await frames.count(), width, long, errors, missing, layout }, null, 1))
await browser.close()
