/**
 * dsh-iui, browser half. The card is its own Chat node outside the Turn's
 * process disclosure, so folding the process never hides it, and it streams
 * while the model writes the `render_ui` call. The tool view inside the process
 * keeps one status line.
 */

import { useMemo, useSyncExternalStore } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import type { ConversationNodeDefinitionInput } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { FrameTheme } from '../catalog/protocol.ts'
import { CardFrame } from './CardFrame.tsx'
import { stateKey } from './card-meta.ts'
import { CARD_NODE_KIND, TOOL_NAME, cardNodeDefinition } from './card-node.ts'
import { frameTheme } from './frame-theme.ts'

/** Client plugin identity. */
export const name = 'dsh-iui'
/** Slots for the tool view and the card node. */
export const inject = ['slots']

/** Theme service surface the card reads; absent in compositions without a theme service. */
interface ThemeHost {
  getTheme(): ThemeSnapshot
}

function useFrameTheme(host: ThemeHost | undefined, subscribe: (listener: () => void) => () => void): FrameTheme {
  const active = useSyncExternalStore(subscribe, () => host?.getTheme().active)
  return useMemo(() => frameTheme(active), [active])
}

interface Injected {
  readonly sessionId: string
  readonly themeHost: ThemeHost | undefined
  readonly subscribeTheme: (listener: () => void) => () => void
}

const statusStyle = { fontSize: 13, opacity: 0.7, padding: '4px 0' } as const

function RenderUiView(props: PropsRuntime<'tool.call.toolview'>) {
  if (props.phase !== 'result') return <div style={statusStyle}>Preparing interactive card…</div>
  if (!props.block.isError) return <div style={statusStyle}>Card shown in the answer.</div>
  const text = props.block.content.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n')
  return <div style={statusStyle}>{text === '' ? 'The card could not be shown.' : text}</div>
}

function CardNodeView(props: PropsRuntime<'conversation.chat.node', typeof CARD_NODE_KIND> & { dshIui: Injected }) {
  const { callId, card } = props.node.data
  const { sessionId, themeHost, subscribeTheme } = props.dshIui
  const theme = useFrameTheme(themeHost, subscribeTheme)
  return (
    <div style={{ margin: '4px 0 8px' }}>
      <CardFrame key={callId} card={card} theme={theme} storageKey={stateKey(sessionId, callId)} />
    </div>
  )
}

/**
 * Register the tool view, the card-node Definition, and its Chat renderer.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  const themeHost = ctx.get('theme') as ThemeHost | undefined
  const subscribeTheme = (listener: () => void) => ctx.on('theme/change', listener)
  const injectFor = (sessionId: unknown) => ({ dshIui: { sessionId: String(sessionId), themeHost, subscribeTheme } })
  ctx.slots.inject('tool.call.toolview', () => ctx.slots.register(
    { name: 'tool.call.toolview', key: TOOL_NAME },
    RenderUiView,
  ))
  ctx.inject(['uiConversation'], (scope) => {
    scope.uiConversation.events.register(cardNodeDefinition as ConversationNodeDefinitionInput)
  })
  ctx.slots.inject('conversation.chat.node', () => ctx.slots.register(
    { name: 'conversation.chat.node', key: CARD_NODE_KIND, inject: injectFor },
    CardNodeView,
  ))
}
