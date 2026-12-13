import { describe, expect, it } from 'vitest'
import { EMPTY_SCAN, scan, type ScanState } from '../src/client/card-stream.ts'

const title = '护照办理 🛂 "快速" 指南 \\ {见下}'
const blocks = [
  { type: 'summary', text: '先预约，再到窗口办理。', highlights: ['带身份证 🪪', 'a "quoted" word'] },
  { type: 'steps', steps: [{ title: '预约 [网上]', detail: 'Path C:\\forms\\a.pdf, then {submit}: done' }, { title: '取号' }] },
  { type: 'notice', tone: 'info', text: 'Fees: ¥120, paid at the window; keys {} [] , : inside text.' },
  { type: 'faq', items: [{ question: '要多久？', answer: '7–10 个工作日 😀' }] },
]

function argumentText(): { text: string; ends: number[] } {
  let text = `{ "title" : ${JSON.stringify(title)},\n  "blocks": [\n`
  const ends: number[] = []
  blocks.forEach((block, index) => {
    text += `    ${JSON.stringify(block, null, index % 2 === 0 ? 1 : undefined)}`
    ends.push(text.length)
    text += index < blocks.length - 1 ? ' ,\n' : '\n'
  })
  return { text: `${text}  ]\n}`, ends }
}

function escapedText(text: string): string {
  return text.replace(/[^\x00-\x7f]/gu, char => Array.from({ length: char.length }, (_, index) => `\\u${char.charCodeAt(index).toString(16).padStart(4, '0')}`).join(''))
}

function expectConsistent(state: ScanState, fed: number, ends: readonly number[], final: { title: string; blocks: readonly unknown[] }) {
  expect(state.blocks).toEqual(final.blocks.slice(0, ends.filter(end => end <= fed).length))
  if (state.title !== undefined) expect(final.title.startsWith(state.title)).toBe(true)
}

function pieces(text: string, seed: number): string[] {
  const parts: string[] = []
  let random = seed
  for (let at = 0; at < text.length;) {
    random = (random * 1_103_515_245 + 12_345) % 2_147_483_648
    const size = 1 + (random % 9)
    parts.push(text.slice(at, at + size))
    at += size
  }
  return parts
}

describe('argument stream reader', () => {
  const { text, ends } = argumentText()
  const final = JSON.parse(text) as { title: string; blocks: unknown[] }

  it('reports the title and blocks of a complete call exactly as JSON.parse reads them', () => {
    const state = scan(EMPTY_SCAN, text)
    expect(state.title).toBe(final.title)
    expect(state.blocks).toEqual(final.blocks)
  })

  it('reports exactly the blocks whose closing brace has arrived, split at every position', () => {
    for (let at = 0; at <= text.length; at++) {
      const first = scan(EMPTY_SCAN, text.slice(0, at))
      expectConsistent(first, at, ends, final)
      const whole = scan(first, text.slice(at))
      expect(whole.title).toBe(final.title)
      expect(whole.blocks).toEqual(final.blocks)
    }
  })

  it('measures the text written so far as the tool measures the parsed card, split at every position', () => {
    const odd = '{ "\\u0074itle" : "\\ud83d\\ude00 \\ud83d \\ude00 \\u0001\\b\\f\\n\\r\\t\\/ \\u2028", "note": [1.50, -0.0, 1e2, 2E-3, true, false, null, {}],\n'
      + ' "other": [{"type": "text", "markdown": "\\u0078 \ud83d"}], "\\u0062locks": [{"type": "summary", "text": "escaped"}] }'
    for (const source of [text, escapedText(text), odd]) {
      const length = JSON.stringify(JSON.parse(source)).length
      for (let at = 0; at <= source.length; at++) expect(scan(scan(EMPTY_SCAN, source.slice(0, at)), source.slice(at)).chars).toBe(length)
    }
    expect(scan(EMPTY_SCAN, odd)).toMatchObject({ title: '😀 \ud83d \ude00 \u0001\b\f\n\r\t/ \u2028', blocks: [{ type: 'summary', text: 'escaped' }] })
  })

  it('reads escaped text the same way in model-sized pieces', () => {
    const escaped = escapedText(text)
    expect(JSON.parse(escaped)).toEqual(final)
    for (const source of [text, escaped]) {
      const blockEnds = source === text ? ends : blocks.map((_, index) => escapedText(text.slice(0, ends[index])).length)
      for (const seed of [1, 2, 3]) {
        let state = EMPTY_SCAN
        let fed = 0
        for (const piece of pieces(source, seed)) {
          state = scan(state, piece)
          fed += piece.length
          expectConsistent(state, fed, blockEnds, final)
        }
        expect(state.title).toBe(final.title)
        expect(state.blocks).toEqual(final.blocks)
      }
    }
  })

  it('keeps the blocks list when a fragment closes no block', () => {
    const state = scan(EMPTY_SCAN, text.slice(0, (ends[0] as number) + 5))
    expect(scan(state, ' ').blocks).toBe(state.blocks)
  })

  it('reads no blocks from text after the blocks array closes', () => {
    expect(scan(EMPTY_SCAN, '{"blocks": [] [{"type": "summary", "text": "ghost"}], "more": [{"type": "summary", "text": "x"}]}').blocks).toEqual([])
  })

  it('leaves out a malformed block and keeps reading after it', () => {
    const state = scan(EMPTY_SCAN, '{"blocks": [{"type": "summary", "text": }, {"type": "summary", "text": "ok"}]}')
    expect(state.blocks).toEqual([{ type: 'summary', text: 'ok' }])
  })

  it('stops reading once the text holds more blocks or deeper nesting than a card may have', () => {
    const summary = '{"type": "summary", "text": "x"}'
    const ten = scan(EMPTY_SCAN, `{"blocks": [${Array.from({ length: 10 }, () => summary).join(', ')}`)
    expect({ blocks: ten.blocks.length, overLimit: ten.overLimit }).toEqual({ blocks: 10, overLimit: false })
    const eleven = scan(ten, ', {"type": "sum')
    expect(eleven.overLimit).toBe(true)
    expect(scan(eleven, `mary"}, ${summary}]}`)).toBe(eleven)
    const nested = (levels: number) => `{"blocks": [{"type": "summary", "text": "x", "extra": ${'['.repeat(levels)}`
    expect(scan(EMPTY_SCAN, nested(29)).overLimit).toBe(false)
    expect(scan(EMPTY_SCAN, nested(30)).overLimit).toBe(true)
  })
})
