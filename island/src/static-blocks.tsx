/** Read-only blocks: summary, notice, quote, tags, and code. */

import { CodeBlock, VisuallyHidden } from '@astryxdesign/core'
import type { CodeBlockSpec, NoticeBlock, QuoteBlock, SummaryBlock, TagsBlock } from '../../src/catalog/spec.ts'
import { Icon, Inline, Mark, Section, useCopy } from './shared.tsx'

/** Summary as an emphasized callout or plain text, with its highlights listed below. */
export function SummaryView({ block, component }: { block: SummaryBlock; component: string }) {
  const points = block.highlights ?? []
  return (
    <Section title={block.title}>
      <p className={component === 'callout' ? 'iui-text is-lead' : 'iui-text'}><Inline text={block.text} /></p>
      {points.length > 0 && <ul className="iui-points">{points.map(point => <li key={point}><Inline text={point} /></li>)}</ul>}
    </Section>
  )
}

const NOTICE_ICON = { info: 'info', success: 'check', warning: 'alert', danger: 'cross', neutral: 'info' } as const

/** Notice as a band across the card or an inline status line. */
export function NoticeView({ block, component }: { block: NoticeBlock; component: string }) {
  const copy = useCopy()
  if (component === 'banner') {
    return (
      <Section isBand>
        <div className={`iui-banner is-${block.tone}`}>
          <Icon name={NOTICE_ICON[block.tone]} />
          <div>
            <p className="iui-text is-strong">{block.title ?? <Inline text={block.text} />}</p>
            {block.title !== undefined && <p className="iui-text is-muted"><Inline text={block.text} /></p>}
          </div>
        </div>
      </Section>
    )
  }
  return (
    <Section>
      <p className="iui-text"><Mark tone={block.tone}>{block.title ?? <VisuallyHidden>{copy.tones[block.tone]}</VisuallyHidden>}</Mark> <Inline text={block.text} /></p>
    </Section>
  )
}

/** Quotation as an indented blockquote or on its own band. */
export function QuoteView({ block, component }: { block: QuoteBlock; component: string }) {
  return (
    <Section isBand={component === 'card'}>
      <figure className={component === 'card' ? 'iui-quote is-main' : 'iui-quote'}>
        <blockquote>{block.text}</blockquote>
        {block.source !== undefined && <figcaption>{block.source}</figcaption>}
      </figure>
    </Section>
  )
}

/** Tags as neutral tokens or tone marks. */
export function TagsView({ block, component }: { block: TagsBlock; component: string }) {
  return (
    <Section title={block.title}>
      <ul className="iui-tags">
        {block.tags.map(tag => (
          <li key={tag.label} className="iui-tag">
            {component === 'badges' ? <Mark tone={tag.tone ?? 'neutral'}>{tag.label}</Mark> : tag.label}
          </li>
        ))}
      </ul>
    </Section>
  )
}

/** Code shown as text, with line numbers when chosen; it is never executed. */
export function CodeView({ block, component }: { block: CodeBlockSpec; component: string }) {
  return (
    <Section title={block.title}>
      <CodeBlock className="iui-code" code={block.code} language={block.language} hasLanguageLabel hasCopyButton={false}
        hasLineNumbers={component === 'numbered'} maxHeight={480} />
    </Section>
  )
}
