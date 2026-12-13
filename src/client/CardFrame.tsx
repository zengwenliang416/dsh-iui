/**
 * The sandboxed frame that hosts the isolated React 19 + Astryx renderer.
 * The frame has an opaque origin (`allow-scripts` only) and a CSP that forbids
 * every network connection, form submission, and external resource, and allows
 * no script but the renderer's hash, so inline event handlers never run;
 * messages are accepted only from this frame's own window.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { CardState, FrameMessage, FrameTheme, RenderMessage } from '../catalog/protocol.ts'
import { EMPTY_STATE, MAX_FRAME_HEIGHT } from '../catalog/protocol.ts'
import type { ResolvedCard } from '../catalog/spec.ts'
import { ISLAND_CSS, ISLAND_SCRIPT, ISLAND_SCRIPT_SOURCE } from './island-assets.generated.ts'
import { loadState, saveState } from './card-meta.ts'

const CSP = `default-src 'none'; script-src ${ISLAND_SCRIPT_SOURCE}; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'`

/** Inline the renderer so the frame never fetches anything. */
const SRCDOC = [
  '<!doctype html><html><head><meta charset="utf-8">',
  `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
  `<style>${ISLAND_CSS.replaceAll('</style', '<\\/style')}</style>`,
  '<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}</style>',
  '</head><body><div id="root"></div>',
  `<script>${ISLAND_SCRIPT}</script>`,
  '</body></html>',
].join('')

/**
 * Open an http or https address in a new tab without giving it a handle to this page; other schemes are ignored.
 * @param url - Address the reader clicked inside the card.
 */
function openWebAddress(url: string): void {
  if (!URL.canParse(url)) return
  const { protocol } = new URL(url)
  if (protocol === 'http:' || protocol === 'https:') window.open(url, '_blank', 'noopener,noreferrer')
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

function onReducedMotionChange(notify: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION)
  query.addEventListener('change', notify)
  return () => { query.removeEventListener('change', notify) }
}

/** Props of one card frame. */
export interface CardFrameProps {
  readonly card: ResolvedCard
  readonly theme: FrameTheme
  /** localStorage key of this card's reader state. */
  readonly storageKey: string
}

/**
 * Render one card in its sandboxed frame. A frame that reloads, for example when Chat moves it, gets the card
 * again and keeps its height until the renderer reports a positive one.
 * @param props - Card, theme, and state key.
 * @returns The frame sized to its content; its height eases to each new size unless the reader asked for reduced motion.
 */
export function CardFrame({ card, theme, storageKey }: CardFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(120)
  const [readyCount, setReadyCount] = useState(0)
  const isMotionReduced = useSyncExternalStore(onReducedMotionChange, () => window.matchMedia(REDUCED_MOTION).matches)
  const state = useRef<CardState>(loadState(storageKey) ?? EMPTY_STATE)
  const message = useMemo(() => ({ kind: 'dsh-iui:render', card, theme, language: document.documentElement.lang || navigator.language }) as const, [card, theme])

  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.source === null || event.source !== frame.current?.contentWindow) return
      const data = event.data as Partial<FrameMessage> | null
      if (data?.kind === 'dsh-iui:ready') setReadyCount(count => count + 1)
      else if (data?.kind === 'dsh-iui:height' && typeof data.height === 'number' && Number.isFinite(data.height) && data.height > 0) {
        setHeight(Math.min(Math.max(Math.ceil(data.height), 40), MAX_FRAME_HEIGHT))
      } else if (data?.kind === 'dsh-iui:state' && data.state !== undefined) {
        state.current = data.state
        saveState(storageKey, data.state)
      } else if (data?.kind === 'dsh-iui:open' && typeof data.url === 'string') {
        openWebAddress(data.url)
      }
    }
    window.addEventListener('message', onMessage)
    return () => { window.removeEventListener('message', onMessage) }
  }, [storageKey])

  useEffect(() => {
    if (readyCount === 0) return
    const render: RenderMessage = { ...message, state: state.current }
    // The opaque-origin frame has no addressable origin, so the target is '*'; only this frame's window receives it.
    frame.current?.contentWindow?.postMessage(render, '*')
  }, [readyCount, message])

  return (
    <iframe
      ref={frame}
      aria-label={card.spec.title ?? 'Interactive card'}
      sandbox="allow-scripts"
      srcDoc={SRCDOC}
      data-dsh-iui-card=""
      style={{ width: '100%', height, border: 0, display: 'block', colorScheme: theme.mode, ...isMotionReduced ? {} : { transition: 'height 240ms cubic-bezier(0.2, 0, 0, 1)' } }}
    />
  )
}
