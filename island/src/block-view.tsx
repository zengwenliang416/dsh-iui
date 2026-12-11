/** One block in its placed component, the context every block renders in, and the boundary around a block that fails. */

import { Component, type ReactNode } from 'react'
import { Theme } from '@astryxdesign/core/theme'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import zhCN from '@astryxdesign/core/locales/zh-CN.generated.js'
import type { CardState, FrameTheme } from '../../src/catalog/protocol.ts'
import type { Block } from '../../src/catalog/spec.ts'
import { ChartView, ComparisonView, MetricsView } from './data-blocks.tsx'
import { CalculatorView, ChecklistView, ChoiceView, FaqView, SectionsView, StepsView } from './interactive-blocks.tsx'
import {
  CalendarView, GalleryView, GlossaryView, PeopleView, ShortcutsView, SourcesView, StatusView, TextView, TimelineView, TimerView, TreeView,
} from './more-blocks.tsx'
import type { themeFor } from './look.ts'
import { CopyContext, Mark, Section, useCopy, type CardCopy } from './shared.tsx'
import { CodeView, NoticeView, QuoteView, SummaryView, TagsView } from './static-blocks.tsx'

export function BlockView({ block, component, index, state, update }: {
  block: Block; component: string; index: number; state: CardState; update: (state: CardState) => void
}): ReactNode {
  const key = String(index)
  const select = (value: string) => { update({ ...state, selections: { ...state.selections, [key]: value } }) }
  switch (block.type) {
    case 'summary': return <SummaryView block={block} component={component} />
    case 'notice': return <NoticeView block={block} component={component} />
    case 'quote': return <QuoteView block={block} component={component} />
    case 'tags': return <TagsView block={block} component={component} />
    case 'code': return <CodeView block={block} component={component} />
    case 'comparison': return <ComparisonView block={block} component={component} />
    case 'metrics': return <MetricsView block={block} component={component} />
    case 'chart': return <ChartView block={block} component={component} />
    case 'faq': return <FaqView block={block} component={component} />
    case 'text': return <TextView block={block} component={component} />
    case 'timeline': return <TimelineView block={block} component={component} />
    case 'tree': return <TreeView block={block} component={component} />
    case 'gallery': return <GalleryView block={block} component={component} />
    case 'glossary': return <GlossaryView block={block} component={component} />
    case 'shortcuts': return <ShortcutsView block={block} component={component} />
    case 'sources': return <SourcesView block={block} component={component} />
    case 'status': return <StatusView block={block} component={component} />
    case 'timer': return <TimerView block={block} component={component} />
    case 'people': return <PeopleView block={block} component={component} />
    case 'calendar': return <CalendarView block={block} component={component} selected={state.selections[key]} select={select} />
    case 'choice': return <ChoiceView block={block} component={component} selected={state.selections[key]} select={select} />
    case 'sections': return <SectionsView block={block} component={component} selected={state.selections[key]} select={select} />
    case 'steps': {
      const saved = Number(state.selections[key])
      const active = Number.isInteger(saved) && saved >= 0 && saved < block.steps.length ? saved : block.current ?? 0
      return <StepsView block={block} component={component} active={active} activate={(next) => { select(String(next)) }} />
    }
    case 'checklist':
      return (
        <ChecklistView block={block} component={component} checked={state.checks[key] ?? []}
          change={(ids) => { update({ ...state, checks: { ...state.checks, [key]: ids } }) }} />
      )
    case 'calculator':
      return (
        <CalculatorView block={block} component={component} values={state.values[key] ?? {}}
          change={(input, value) => { update({ ...state, values: { ...state.values, [key]: { ...state.values[key], [input]: value } } }) }} />
      )
  }
}

function BlockFailed(): ReactNode {
  return <Section><p className="iui-text"><Mark tone="danger">{useCopy().blockFailed}</Mark></p></Section>
}

export class BlockBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    return this.state.failed ? <BlockFailed /> : this.props.children
  }
}

/**
 * Copy, locale, and theme around a card's blocks.
 * @param props - Card copy, renderer theme, color scheme, and the blocks.
 * @returns The blocks in their context.
 */
export function CardScope({ copy, theme, mode, children }: {
  copy: CardCopy; theme: ReturnType<typeof themeFor>; mode: FrameTheme['mode']; children: ReactNode
}): ReactNode {
  return (
    <CopyContext.Provider value={copy}>
      <InternationalizationProvider {...copy.locale === 'zh-CN' ? { locale: 'zh-CN', messages: { 'zh-CN': zhCN } } : { locale: 'en' }}>
        <Theme theme={theme} mode={mode}>{children}</Theme>
      </InternationalizationProvider>
    </CopyContext.Provider>
  )
}
