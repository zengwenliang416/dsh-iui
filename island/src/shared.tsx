/** Helpers and block-independent pieces shared by the renderer's block views. */

import { createContext, useContext, type CSSProperties, type ReactNode } from 'react'
import type { FrameMessage } from '../../src/catalog/protocol.ts'

/**
 * Format a value with its optional unit; numbers get the locale's digit grouping.
 * @param value - Number or text.
 * @param locale - Locale of the card, such as zh-CN or en.
 * @param unit - Unit appended after a space.
 * @param decimals - Fixed decimals for numbers; integers default to none and others to one.
 * @returns Display text.
 */
export function formatValue(value: string | number, locale: string, unit?: string, decimals?: number): string {
  const digits = decimals ?? (Number.isInteger(value) ? 0 : 1)
  const text = typeof value === 'number' ? value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }) : value
  return unit === undefined ? text : `${text} ${unit}`
}

const INLINE_MARKUP = /`([^`]+)`|(?<!\*)\*\*(?![\s*])(.+?)(?<![\s*])\*\*(?!\*)|(?<!!)\[([^[\]]+)\]\((https?:\/\/(?:[^\s()<>]|\([^\s()<>]*\))+)\)/gi

/**
 * Model-written text with inline Markdown: `**bold**`, `` `code` ``, and `[text](https://…)` links, built as elements.
 * Everything else, raw HTML and links of other schemes included, shows as the characters written.
 * @param props - The text.
 * @returns The text with its marked spans formatted.
 */
export function Inline({ text }: { text: string }): ReactNode {
  const nodes: ReactNode[] = []
  let end = 0
  for (const match of text.matchAll(INLINE_MARKUP)) {
    const [whole, code, bold, label, url] = match
    const node = code !== undefined ? <code key={match.index} className="iui-inline-code">{code}</code>
      : bold !== undefined ? <strong key={match.index}><Inline text={bold} /></strong>
      : url !== undefined && URL.canParse(url) ? <a key={match.index} className="iui-inline-link" href={url}>{label}</a>
      : null
    if (node === null) continue
    nodes.push(text.slice(end, match.index), node)
    end = match.index + whole.length
  }
  nodes.push(text.slice(end))
  return nodes
}

/**
 * One block of the card: its heading row, then its content. Content marked `iui-flush` ends the block and runs to its side and bottom edges.
 * @param props - Optional title, optional content at the end of the heading row, whether the block sits on the band color, and the content.
 * @returns The block section; the heading row is left out when there is neither a title nor an aside.
 */
export function Section({ title, aside, isBand = false, children }: {
  title?: string; aside?: ReactNode; isBand?: boolean; children: ReactNode
}): ReactNode {
  return (
    <section className={isBand ? 'iui-block is-band' : 'iui-block'}>
      {(title !== undefined || aside !== undefined) && (
        <header className="iui-block-head">
          {title !== undefined && <h3 className="iui-block-title">{title}</h3>}
          {aside}
        </header>
      )}
      {children}
    </section>
  )
}

/**
 * The column count a grid or table lays out for, as the custom property card.css reads.
 * @param count - Number of columns.
 * @returns The inline style.
 */
export function columns(count: number): CSSProperties {
  return { '--iui-columns': String(count) } as CSSProperties
}

const ICON_PATHS = {
  check: 'M3.5 8.5l3 3 6-7',
  cross: 'M4.5 4.5l7 7m0-7l-7 7',
  alert: 'M8 2.5 14.5 13.5h-13zM8 6.5v3.5m0 1.75v.25',
  info: 'M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM8 7.25v4m0-6.5v.25',
  previous: 'M10 3.5 5.5 8l4.5 4.5',
  next: 'M6 3.5 10.5 8 6 12.5',
} as const

/**
 * A decorative line icon in the current text color.
 * @param name - Which icon.
 * @returns The icon, hidden from assistive technology.
 */
export function Icon({ name }: { name: keyof typeof ICON_PATHS }): ReactNode {
  return <svg className="iui-icon" viewBox="0 0 16 16" aria-hidden><path d={ICON_PATHS[name]} /></svg>
}

type Tone = 'info' | 'success' | 'warning' | 'danger' | 'neutral'

const TONE_ICON = { info: 'info', success: 'check', warning: 'alert', danger: 'cross', neutral: undefined } as const

/**
 * A short word in its tone color, led by the tone's icon; the text around it stays neutral.
 * @param props - Tone and the word.
 * @returns The mark.
 */
export function Mark({ tone, children }: { tone: Tone; children: ReactNode }): ReactNode {
  const icon = TONE_ICON[tone]
  return <span className={`iui-mark is-${tone}`}>{icon !== undefined && <Icon name={icon} />}{children}</span>
}

/**
 * A thin progress track.
 * @param props - Filled share from `value` of `max`; `label` names it as a progress bar, and without one it is decoration
 * beside text that already states the progress; `isData` draws a figure from the content in ink instead of the reader's accent.
 * @returns The track.
 */
export function Meter({ value, max, label, isData = false }: { value: number; max: number; label?: string; isData?: boolean }): ReactNode {
  const share = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0
  return (
    <span className={isData ? 'iui-meter is-data' : 'iui-meter'}
      {...label === undefined ? { 'aria-hidden': true } : { role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': Math.min(Math.max(value, 0), max) }}>
      <span className="iui-meter-fill" style={{ inlineSize: `${String(share * 100)}%` }} />
    </span>
  )
}

const COPY = {
  zh: {
    locale: 'zh-CN',
    correct: '正确', incorrect: '再想想', answer: '正确答案', chooseSection: '选择查看的内容', keys: '快捷键', action: '作用',
    start: '开始', pause: '暂停', resume: '继续', reset: '重置', timeUp: '时间到', chooseDay: '选择日期',
    blockFailed: '这个块无法显示', done: '已完成',
    states: { ok: '正常', warning: '注意', error: '异常', pending: '进行中', info: '信息' },
    tones: { info: '提示', success: '成功', warning: '注意', danger: '警告' },
  },
  en: {
    locale: 'en',
    correct: 'Correct', incorrect: 'Not quite', answer: 'Correct answer', chooseSection: 'Choose a section', keys: 'Keys', action: 'Action',
    start: 'Start', pause: 'Pause', resume: 'Resume', reset: 'Reset', timeUp: 'Time is up', chooseDay: 'Choose a day',
    blockFailed: 'This block could not be shown', done: 'done',
    states: { ok: 'OK', warning: 'Warning', error: 'Error', pending: 'In progress', info: 'Info' },
    tones: { info: 'Note', success: 'Success', warning: 'Warning', danger: 'Danger' },
  },
} as const

/** Card copy in the host language. */
export type CardCopy = (typeof COPY)['en'] | (typeof COPY)['zh']

/**
 * Pick the card copy for a host language tag; languages other than Chinese use English.
 * @param language - Host UI language tag.
 * @returns The copy dictionary.
 */
export function copyFor(language: string): CardCopy {
  return language.toLowerCase().startsWith('zh') ? COPY.zh : COPY.en
}

/** Copy of the card being rendered. */
export const CopyContext = createContext<CardCopy>(COPY.en)

/**
 * Read the card copy.
 * @returns The copy dictionary of the current card.
 */
export function useCopy(): CardCopy {
  return useContext(CopyContext)
}

/**
 * Ask the host to open a link; the frame itself never navigates.
 * @param url - Address of the clicked link.
 */
export function openLink(url: string): void {
  window.parent.postMessage({ kind: 'dsh-iui:open', url } satisfies FrameMessage, '*')
}
