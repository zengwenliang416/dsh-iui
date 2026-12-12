/**
 * The `render_ui` card as its own Chat node, outside the Turn's process
 * disclosure. While the model writes the call, the node reads the argument
 * deltas from `assistant/live-chunk` and draws the title and each completed
 * block; `tool/call` brings the whole arguments and `tool/result` the decided
 * card. A replayed Session has no live chunks and builds the same node from
 * `tool/call` and `tool/result`.
 */

import type { ChatNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import type {
  ConversationLocation, ConversationMatch, ConversationMatchResult, ConversationNodeContext,
  ConversationNodeDefinitionInput, ConversationStartMatch,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { BLOCK_TYPES, type Block, type Placement, type ResolvedCard } from '../catalog/spec.ts'
import { ruleComponent } from '../decide/rules.ts'
import { cardFromMeta } from './card-meta.ts'
import { EMPTY_SCAN, scan, type Draft, type ScanState } from './card-stream.ts'

/** Chat renderer kind of the card node. */
export const CARD_NODE_KIND = 'dsh-iui-card'
/** The tool whose calls the node draws. */
export const TOOL_NAME = 'render_ui'

/** Renderer payload of one visible card node. */
export interface CardNodeData {
  readonly callId: string
  readonly card: ResolvedCard
}

declare module '@deepseek-ai/dsh-client-ui-chat/client' {
  interface ChatNodeDataMap {
    'dsh-iui-card': CardNodeData
  }
}

type CardNode = ChatNode<typeof CARD_NODE_KIND>

type CardEvent =
  | { readonly kind: 'delta'; readonly callId: string; readonly name: string | undefined; readonly text: string }
  | { readonly kind: 'written'; readonly callId: string; readonly name: string; readonly text: string }
  | { readonly kind: 'call'; readonly callId: string; readonly seq: number; readonly text: string }
  | { readonly kind: 'result'; readonly callId: string; readonly card: ResolvedCard | undefined }

type CardState =
  | { readonly phase: 'unidentified' }
  | { readonly phase: 'writing'; readonly scan: ScanState; readonly card: ResolvedCard | undefined }
  | { readonly phase: 'running'; readonly card: ResolvedCard | undefined; readonly callSeq: number }
  | { readonly phase: 'settled'; readonly card: ResolvedCard; readonly callSeq: number }
  | { readonly phase: 'failed' }

const UNIDENTIFIED: CardState = { phase: 'unidentified' }
const FAILED: CardState = { phase: 'failed' }

/**
 * Seq offset that puts the streaming card right after DSH's Tool row, which is placed at the
 * same first delta; the order of the reply, the card, and the final answer then holds live and on replay.
 */
const AFTER_TOOL_ROW = 1e-9

interface EventLike {
  readonly type: string
  readonly seq: number
  readonly data: unknown
  readonly surfaceOp?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function callIdOf(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

function liveChunkEvent(data: Record<string, unknown>): CardEvent | undefined {
  const chunk = data.chunk
  if (!isRecord(chunk)) return undefined
  if (chunk.type === 'tool-call-delta') {
    const callId = callIdOf(chunk.id)
    if (callId === undefined || typeof chunk.argumentsDelta !== 'string') return undefined
    const name = typeof chunk.name === 'string' && chunk.name !== '' ? chunk.name : undefined
    return { kind: 'delta', callId, name, text: chunk.argumentsDelta }
  }
  const block = chunk.block
  if (chunk.type !== 'block-end' || !isRecord(block) || block.type !== 'tool-call') return undefined
  const callId = callIdOf(block.id)
  if (callId === undefined || typeof block.name !== 'string' || typeof block.arguments !== 'string') return undefined
  return { kind: 'written', callId, name: block.name, text: block.arguments }
}

function parseEvent(event: EventLike): CardEvent | undefined {
  const data = event.data
  if (!isRecord(data)) return undefined
  switch (event.type) {
    case 'assistant/live-chunk':
      return liveChunkEvent(data)
    case 'tool/call': {
      const callId = callIdOf(data.callId)
      if (callId === undefined || data.name !== TOOL_NAME || typeof data.arguments !== 'string') return undefined
      return { kind: 'call', callId, seq: event.seq, text: data.arguments }
    }
    case 'tool/result': {
      // Like DSH's own Tool row, only the appended result counts; a replacing copy is compaction's text for the model.
      if (event.surfaceOp !== 'append') return undefined
      const message = data.message
      if (!isRecord(message) || !isRecord(message.source)) return undefined
      const callId = callIdOf(message.source.callId)
      if (callId === undefined) return undefined
      return { kind: 'result', callId, card: message.isError === true ? undefined : cardFromMeta(data.meta) }
    }
    default:
      return undefined
  }
}

const HIGH_SURROGATE = /[\uD800-\uDBFF]$/u

function previewComponent(block: unknown): string | undefined {
  if (!isRecord(block) || typeof block.type !== 'string' || !(BLOCK_TYPES as readonly string[]).includes(block.type)) return undefined
  try {
    return ruleComponent(block as unknown as Block)
  } catch (_error) {
    // TypeError: the rules read fields that only the tool's validation guarantees, so this block waits for the result.
    return undefined
  }
}

function previewCard(draft: Draft): ResolvedCard | undefined {
  const title = draft.title?.replace(HIGH_SURROGATE, '') ?? ''
  const blocks: Block[] = []
  const placements: Placement[] = []
  for (const block of draft.blocks) {
    const component = previewComponent(block)
    if (component === undefined) continue
    blocks.push(block as Block)
    placements.push({ component, source: 'rules' })
  }
  if (title === '' && blocks.length === 0) return undefined
  return { spec: title === '' ? { blocks } : { title, blocks }, placements }
}

function writing(previous: ScanState | undefined, card: ResolvedCard | undefined, text: string): CardState {
  const next = scan(previous ?? EMPTY_SCAN, text)
  const isUnchanged = previous !== undefined && next.title === previous.title && next.blocks === previous.blocks
  return { phase: 'writing', scan: next, card: isUnchanged ? card : previewCard(next) }
}

function advance(state: CardState, event: CardEvent | undefined): CardState {
  if (event === undefined) return state
  switch (event.kind) {
    case 'delta':
      return state.phase === 'writing' ? writing(state.scan, state.card, event.text) : state
    case 'written':
      return state.phase === 'unidentified' && event.name === TOOL_NAME ? writing(undefined, undefined, event.text) : state
    case 'call':
      if (state.phase !== 'unidentified' && state.phase !== 'writing') return state
      return { phase: 'running', card: previewCard(scan(EMPTY_SCAN, event.text)), callSeq: event.seq }
    case 'result':
      if (state.phase !== 'running') return state
      return event.card === undefined ? FAILED : { phase: 'settled', card: event.card, callSeq: state.callSeq }
  }
}

function begin(match: ConversationStartMatch): CardState {
  const event = parseEvent(match.event as EventLike)
  if (event?.kind === 'delta') return event.name === TOOL_NAME ? writing(undefined, undefined, event.text) : UNIDENTIFIED
  return advance(UNIDENTIFIED, event)
}

function isTurnClosed(location: ConversationLocation): boolean {
  return (location.kind === 'step' || location.kind === 'turn') && location.turn.status === 'closed'
}

function shownCard(state: CardState, start: ConversationStartMatch): { readonly card: ResolvedCard; readonly anchorSeq: number } | undefined {
  switch (state.phase) {
    case 'unidentified':
    case 'failed':
      return undefined
    case 'writing':
      return state.card === undefined || isTurnClosed(start.location) ? undefined : { card: state.card, anchorSeq: start.event.seq + AFTER_TOOL_ROW }
    case 'running':
      return state.card === undefined ? undefined : { card: state.card, anchorSeq: state.callSeq }
    case 'settled':
      return { card: state.card, anchorSeq: state.callSeq }
  }
}

function isUnchangedInCall(previous: ResolvedCard, next: ResolvedCard): boolean {
  return previous.spec.title === next.spec.title && previous.spec.blocks.length === next.spec.blocks.length
    && previous.placements.every((placement, index) => placement.component === next.placements[index]?.component && placement.source === next.placements[index]?.source)
}

function hidden(current: CardNode | null | undefined): CardNode | null {
  if (current == null) return null
  return current.visibility === 'hidden' ? current : { ...current, visibility: 'hidden' }
}

function buildViewNode(context: ConversationNodeContext<CardState>): CardNode | null {
  const current = context.current.get('chat') as CardNode | null | undefined
  const { state, start } = context
  const shown = state === undefined || start === undefined ? undefined : shownCard(state, start)
  if (shown === undefined || start === undefined) return hidden(current)
  const card = current != null && isUnchangedInCall(current.data.card, shown.card) ? current.data.card : shown.card
  const { location } = start
  if (current != null && current.visibility === 'visible' && current.data.card === card
    && current.anchorSeq === shown.anchorSeq && current.location === location) return current
  return {
    key: context.key, kind: CARD_NODE_KIND, id: context.id, target: 'chat', anchorSeq: shown.anchorSeq, location,
    visibility: 'visible', groupTree: 'turn', data: current?.data.card === card ? current.data : { callId: context.id, card },
  }
}

function match(event: EventLike): ConversationMatchResult | null {
  const parsed = parseEvent(event)
  if (parsed === undefined) return null
  return { id: parsed.callId, role: parsed.kind === 'result' ? 'update' : 'start' }
}

/** The card node Definition; its Chat node stands in the Turn, outside the process disclosure. */
export const cardNodeDefinition: ConversationNodeDefinitionInput<CardState> = {
  kind: CARD_NODE_KIND,
  target: 'chat',
  match: { 'assistant/live-chunk': match, 'tool/call': match, 'tool/result': match },
  start: (_context, startMatch) => begin(startMatch),
  update: (context, next: ConversationMatch) => advance(context.state, parseEvent(next.event as EventLike)),
  publication: next => next.event.type === 'assistant/live-chunk' ? 'animation-frame' : 'immediate',
  buildViewNode,
}
