/**
 * Isolated card renderer: React 19 and Astryx inside the card's sandboxed
 * iframe. It receives the decided card from the host frame, renders each block
 * with its placed component, and reports its height and reader state back.
 */

import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import './card.css'
import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MAX_FRAME_HEIGHT, type CardState, type FrameMessage, type RenderMessage } from '../../src/catalog/protocol.ts'
import { BlockBoundary, BlockView, CardScope } from './block-view.tsx'
import { themeFor } from './look.ts'
import { copyFor, openLink } from './shared.tsx'

function post(message: FrameMessage): void {
  window.parent.postMessage(message, '*')
}

function App() {
  const [message, setMessage] = useState<RenderMessage | null>(null)
  const [state, setState] = useState<CardState | null>(null)
  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.source !== window.parent) return
      const data = event.data as Partial<RenderMessage> | null
      if (data?.kind !== 'dsh-iui:render') return
      const render = data as RenderMessage
      setMessage(render)
      // Older saved state predates checklist ticks.
      setState({ ...render.state, checks: render.state.checks ?? {} })
    }
    window.addEventListener('message', onMessage)
    post({ kind: 'dsh-iui:ready' })
    return () => { window.removeEventListener('message', onMessage) }
  }, [])
  const isDrawn = message !== null && state !== null
  useEffect(() => {
    if (!isDrawn) return
    // Measure the content, not the document: the document's scrollHeight never drops below the frame's
    // current height, so a card that grew once would keep its height after it shrinks. The content's scrollHeight
    // also covers what its last block lays out below the content box, such as an accordion trigger.
    const content = document.getElementById('root')
    if (content === null) return
    const report = () => {
      const height = Math.max(Math.ceil(content.getBoundingClientRect().height), content.scrollHeight)
      document.documentElement.style.overflowY = height > MAX_FRAME_HEIGHT ? 'auto' : 'hidden'
      post({ kind: 'dsh-iui:height', height })
    }
    const observer = new ResizeObserver(report)
    observer.observe(content)
    report()
    return () => { observer.disconnect() }
  }, [isDrawn])
  const theme = useMemo(() => themeFor(message?.theme), [message?.theme])
  const copy = useMemo(() => copyFor(message?.language ?? 'en'), [message?.language])
  if (!isDrawn) return null
  const update = (next: CardState) => {
    setState(next)
    post({ kind: 'dsh-iui:state', state: next })
  }
  const { card } = message
  return (
    <CardScope copy={copy} theme={theme} mode={message.theme.mode}>
      <article className="iui-card">
        {card.spec.title !== undefined && <h2 className="iui-card-title">{card.spec.title}</h2>}
        {card.spec.blocks.map((block, index) => {
          const component = card.placements[index]?.component ?? ''
          return (
            <BlockBoundary key={`${String(index)}:${component}`}>
              <BlockView block={block} component={component} index={index} state={state} update={update} />
            </BlockBoundary>
          )
        })}
      </article>
    </CardScope>
  )
}

// Links rendered by components (Citation, Markdown) go to the host instead of navigating the frame.
document.addEventListener('click', (event) => {
  const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null
  if (anchor === null) return
  event.preventDefault()
  openLink((anchor as HTMLAnchorElement).href)
}, true)

const root = document.getElementById('root')
if (root !== null) createRoot(root).render(<StrictMode><App /></StrictMode>)
