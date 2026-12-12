/**
 * Text, timeline, tree, gallery, glossary, shortcuts, sources, status, timer,
 * people, and calendar blocks. Links never navigate the frame: the renderer
 * hands them to the host, which opens web addresses outside the card.
 */

import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { Avatar, Button, Calendar, Citation, InfoTip, Kbd, Markdown, TreeList } from '@astryxdesign/core'
import { useTranslator } from '@astryxdesign/core/i18n'
import type { TreeListItemData } from '@astryxdesign/core/TreeList'
import type {
  CalendarBlock, GalleryBlock, GlossaryBlock, PeopleBlock, ShortcutsBlock, SourcesBlock, StatusBlock, TextBlock,
  TimelineBlock, TimerBlock, TreeBlock, TreeNode,
} from '../../src/catalog/spec.ts'
import { columns, Icon, Inline, Mark, Meter, openLink, Section, useCopy } from './shared.tsx'

/** Markdown explanation; links open outside the card. */
export function TextView({ block, component }: { block: TextBlock; component: string }) {
  return (
    <Section title={block.title}>
      <Markdown density={component === 'compact' ? 'compact' : 'default'} headingLevelStart={4}>
        {block.markdown}
      </Markdown>
    </Section>
  )
}

/** Timeline as a vertical line of events or a dated list. */
export function TimelineView({ block, component }: { block: TimelineBlock; component: string }) {
  if (component === 'vertical-steps') {
    return (
      <Section title={block.title}>
        <ol className="iui-timeline">
          {block.events.map((event, index) => (
            <li key={index}>
              <p className="iui-note">{event.date}</p>
              <p className="iui-text is-strong">{event.title}</p>
              {event.detail !== undefined && <p className="iui-text is-muted"><Inline text={event.detail} /></p>}
            </li>
          ))}
        </ol>
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <ol className="iui-rows iui-flush">
        {block.events.map((event, index) => (
          <li key={index} className="iui-row">
            <span className="iui-row-lead iui-note">{event.date}</span>
            <div className="iui-row-main">
              <p className="iui-text is-strong">{event.title}</p>
              {event.detail !== undefined && <p className="iui-text is-muted"><Inline text={event.detail} /></p>}
            </div>
          </li>
        ))}
      </ol>
    </Section>
  )
}

function treeItems(nodes: readonly TreeNode[], prefix: string): TreeListItemData[] {
  return nodes.map((node, index) => {
    const id = `${prefix}${String(index)}`
    return {
      id,
      label: node.label,
      ...node.detail === undefined ? {} : { description: node.detail },
      ...node.children === undefined || node.children.length === 0 ? {} : { children: treeItems(node.children, `${id}.`), isExpanded: prefix === '' },
    }
  })
}

function NestedList({ nodes, depth }: { nodes: readonly TreeNode[]; depth: number }) {
  return (
    <ul className="iui-outline">
      {nodes.map((node, index) => (
        <li key={index}>
          <span className={depth === 0 ? 'iui-text is-strong' : 'iui-text'}>{node.label}</span>
          {node.detail !== undefined && <span className="iui-text is-muted"> — {node.detail}</span>}
          {node.children !== undefined && <NestedList nodes={node.children} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  )
}

/** Hierarchy as an expandable tree or an indented list. */
export function TreeView({ block, component }: { block: TreeBlock; component: string }) {
  const items = useMemo(() => treeItems(block.nodes, ''), [block.nodes])
  return (
    <Section title={block.title}>
      {component === 'tree' ? <TreeList items={items} density="balanced" /> : <NestedList nodes={block.nodes} depth={0} />}
    </Section>
  )
}

function GalleryItem({ item }: { item: GalleryBlock['items'][number] }) {
  return (
    <>
      {item.tag !== undefined && <p><span className="iui-tag">{item.tag}</span></p>}
      <p className="iui-text is-strong">{item.title}</p>
      <p className="iui-text is-muted"><Inline text={item.text} /></p>
    </>
  )
}

/** Parallel items paged one at a time or laid out as a grid. */
export function GalleryView({ block, component }: { block: GalleryBlock; component: string }) {
  const translate = useTranslator()
  const [page, setPage] = useState(0)
  const region = useRef<HTMLDivElement>(null)
  const previous = useRef<HTMLButtonElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  if (component !== 'carousel') {
    return (
      <Section title={block.title}>
        <div className="iui-cells iui-flush" style={columns(Math.min(block.items.length, 3))}>
          {block.items.map(item => <div key={item.title} className="iui-cell"><GalleryItem item={item} /></div>)}
        </div>
      </Section>
    )
  }
  const total = block.items.length
  const last = total - 1
  const shown = Math.min(page, last)
  const turn = (to: number) => {
    if (to < 0 || to > last) return
    const disabling = to === 0 ? previous.current : to === last ? next.current : null
    if (disabling !== null && disabling === disabling.ownerDocument.activeElement) region.current?.focus()
    setPage(to)
  }
  return (
    <Section title={block.title}>
      <div ref={region} className="iui-carousel" role="region" aria-roledescription="carousel" aria-label={block.title ?? block.items[0]?.title ?? ''} tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          event.preventDefault()
          turn(shown + (event.key === 'ArrowLeft' ? -1 : 1))
        }}>
        <div className="iui-slides">
          {block.items.map((item, index) => (
            <div key={item.title} className={index === shown ? 'iui-slide is-shown' : 'iui-slide'} role="group" aria-roledescription="slide"
              aria-label={translate('@astryx.carousel.slideLabel', { current: index + 1, total })}>
              <GalleryItem item={item} />
            </div>
          ))}
        </div>
        <span className="iui-pager">
          <button ref={previous} type="button" aria-label={translate('@astryx.carousel.scrollLeft')} disabled={shown === 0} onClick={() => { turn(shown - 1) }}>
            <Icon name="previous" />
          </button>
          <span className="iui-note" aria-live="polite">{shown + 1} / {total}</span>
          <button ref={next} type="button" aria-label={translate('@astryx.carousel.scrollRight')} disabled={shown === last} onClick={() => { turn(shown + 1) }}>
            <Icon name="next" />
          </button>
        </span>
      </div>
    </Section>
  )
}

/** Glossary as a definition list, inline definition tips, or a list. */
export function GlossaryView({ block, component }: { block: GlossaryBlock; component: string }) {
  if (component === 'infotips') {
    return (
      <Section title={block.title}>
        <ul className="iui-terms">
          {block.terms.map(term => (
            <li key={term.term}>
              <span className="iui-text is-strong">{term.term}</span>
              <InfoTip label={term.term} content={<Inline text={term.definition} />} size="sm" />
            </li>
          ))}
        </ul>
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <dl className="iui-rows iui-flush">
        {block.terms.map(term => (
          <div key={term.term} className={component === 'metadata' ? 'iui-row is-pair' : 'iui-row is-stacked'}>
            <dt className={component === 'metadata' ? undefined : 'iui-text is-strong'}>{term.term}</dt>
            <dd className={component === 'metadata' ? undefined : 'iui-text is-muted'}><Inline text={term.definition} /></dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

/** Shortcuts as a table or a list, with keys drawn as keyboard keys. */
export function ShortcutsView({ block, component }: { block: ShortcutsBlock; component: string }) {
  const copy = useCopy()
  if (component === 'table') {
    return (
      <Section title={block.title}>
        <div className="iui-table-wrap iui-flush">
          <table className="iui-table" style={columns(2)}>
            <thead>
              <tr><th scope="col">{copy.keys}</th><th scope="col">{copy.action}</th></tr>
            </thead>
            <tbody>
              {block.shortcuts.map(shortcut => (
                <tr key={shortcut.keys}><td><Kbd keys={shortcut.keys} /></td><td>{shortcut.action}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <ul className="iui-rows iui-flush">
        {block.shortcuts.map(shortcut => (
          <li key={shortcut.keys} className="iui-row">
            <span className="iui-row-main iui-text">{shortcut.action}</span>
            <span className="iui-row-trail"><Kbd keys={shortcut.keys} /></span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

/** Sources as numbered citations or a link list; both open outside the card. */
export function SourcesView({ block, component }: { block: SourcesBlock; component: string }) {
  if (component === 'citations') {
    return (
      <Section title={block.title}>
        <ol className="iui-lines">
          {block.sources.map((source, index) => (
            <li key={source.url}>
              <Citation source={{ title: source.title, url: source.url }} number={index + 1} variant="number" />
              <span className="iui-text">{source.title}{source.note !== undefined && <span className="iui-text is-muted"> · {source.note}</span>}</span>
            </li>
          ))}
        </ol>
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <ul className="iui-rows iui-flush">
        {block.sources.map(source => (
          <li key={source.url} className="iui-row is-stacked">
            <button type="button" className="iui-link iui-text is-strong" onClick={() => { openLink(source.url) }}>{source.title}</button>
            <span className="iui-note">{source.note ?? new URL(source.url).hostname}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

const STATE_TONE = { ok: 'success', warning: 'warning', error: 'danger', pending: 'neutral', info: 'info' } as const

/** Status as dots or marks. */
export function StatusView({ block, component }: { block: StatusBlock; component: string }) {
  const copy = useCopy()
  if (component === 'dots') {
    return (
      <Section title={block.title}>
        <ul className="iui-lines">
          {block.items.map(item => (
            <li key={item.label}>
              <span className={`iui-dot is-${STATE_TONE[item.state]}${item.state === 'pending' ? ' is-pulsing' : ''}`} role="img" aria-label={copy.states[item.state]} />
              <span className="iui-text">{item.label}{item.note !== undefined && <span className="iui-text is-muted"> · <Inline text={item.note} /></span>}</span>
            </li>
          ))}
        </ul>
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <ul className="iui-rows iui-flush">
        {block.items.map(item => (
          <li key={item.label} className="iui-row">
            <div className="iui-row-main">
              <p className="iui-text is-strong">{item.label}</p>
              {item.note !== undefined && <p className="iui-text is-muted"><Inline text={item.note} /></p>}
            </div>
            <span className="iui-row-trail"><Mark tone={STATE_TONE[item.state]}>{copy.states[item.state]}</Mark></span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds))
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`
}

/** A countdown or stopwatch that runs only in this card. */
export function TimerView({ block, component }: { block: TimerBlock; component: string }) {
  const copy = useCopy()
  const total = block.minutes * 60
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [banked, setBanked] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (startedAt === null) return
    const tick = setInterval(() => { setNow(Date.now()) }, 250)
    return () => { clearInterval(tick) }
  }, [startedAt])
  const elapsed = banked + (startedAt === null ? 0 : (now - startedAt) / 1000)
  const finished = component === 'countdown' && elapsed >= total
  useEffect(() => {
    if (finished && startedAt !== null) {
      setBanked(total)
      setStartedAt(null)
    }
  }, [finished, startedAt, total])
  const toggle = () => {
    if (startedAt === null) {
      setNow(Date.now())
      setStartedAt(Date.now())
    } else {
      setBanked(elapsed)
      setStartedAt(null)
    }
  }
  const reset = () => {
    setStartedAt(null)
    setBanked(0)
  }
  return (
    <Section title={block.title}>
      <p className="iui-text is-strong">{block.label}</p>
      <p className="iui-clock" role="timer">{finished ? copy.timeUp : clock(component === 'countdown' ? total - elapsed : elapsed)}</p>
      {component === 'countdown' && <Meter label={block.label} value={Math.min(elapsed, total)} max={total} />}
      <div className="iui-actions">
        <Button label={startedAt === null ? (elapsed > 0 && !finished ? copy.resume : copy.start) : copy.pause} variant="primary"
          isDisabled={finished} onClick={toggle} />
        <Button label={copy.reset} variant="secondary" onClick={reset} />
      </div>
    </Section>
  )
}

/** People as a list or a grid, each with an avatar. */
export function PeopleView({ block, component }: { block: PeopleBlock; component: string }) {
  if (component === 'cards') {
    return (
      <Section title={block.title}>
        <ul className="iui-cells iui-flush" style={columns(Math.min(block.people.length, 3))}>
          {block.people.map(person => (
            <li key={person.name} className="iui-cell is-person">
              <span><Avatar name={person.name} size="md" /></span>
              <div>
                <p className="iui-text is-strong">{person.name}</p>
                {person.role !== undefined && <p className="iui-text is-muted">{person.role}</p>}
                {person.note !== undefined && <p className="iui-note">{person.note}</p>}
              </div>
            </li>
          ))}
        </ul>
      </Section>
    )
  }
  return (
    <Section title={block.title}>
      <ul className="iui-rows iui-flush">
        {block.people.map(person => (
          <li key={person.name} className="iui-row">
            <span className="iui-row-lead"><Avatar name={person.name} size="sm" /></span>
            <div className="iui-row-main">
              <p className="iui-text is-strong">{person.name}</p>
              {(person.role !== undefined || person.note !== undefined) && <p className="iui-note">{[person.role, person.note].filter(Boolean).join(' · ')}</p>}
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}

type CalendarDay = Extract<NonNullable<ComponentProps<typeof Calendar>['value']>, string>

function localDay(date: Date): string {
  return `${String(date.getFullYear())}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** Calendar of planned days, or an agenda grouped by day. */
export function CalendarView({ block, component, selected, select }: {
  block: CalendarBlock; component: string; selected: string | undefined; select: (day: string) => void
}) {
  const copy = useCopy()
  const days = useMemo(() => [...new Set(block.events.map(event => event.date))].sort(), [block.events])
  const planned = useMemo(() => new Set(days), [days])
  const byDay = (day: string) => block.events.filter(event => event.date === day)
  if (component === 'agenda') {
    return (
      <Section title={block.title}>
        <ol className="iui-rows iui-flush">
          {days.map(day => (
            <li key={day} className="iui-row">
              <span className="iui-row-lead iui-note">{day}</span>
              <ul className="iui-row-main iui-agenda">
                {byDay(day).map(event => (
                  <li key={event.title}>
                    <span className="iui-text is-strong">{event.title}</span>
                    {event.detail !== undefined && <span className="iui-text is-muted"> — <Inline text={event.detail} /></span>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </Section>
    )
  }
  // The host validated every date as YYYY-MM-DD.
  const day = (selected !== undefined && days.includes(selected) ? selected : days[0]) as CalendarDay | undefined
  return (
    <Section title={block.title}>
      <div className="iui-calendar">
        <Calendar mode="single" value={day ?? null} {...day === undefined ? {} : { focusDate: day }}
          onChange={(next: string | null) => { if (next !== null) select(next) }}
          dateConstraints={[date => planned.has(localDay(date))]} />
        <div className="iui-day">
          <p className="iui-note">{day ?? copy.chooseDay}</p>
          {day === undefined ? null : byDay(day).map(event => (
            <div key={event.title}>
              <p className="iui-text is-strong">{event.title}</p>
              {event.detail !== undefined && <p className="iui-text is-muted"><Inline text={event.detail} /></p>}
            </div>
          ))}
        </div>
      </div>
    </Section>
  )
}
