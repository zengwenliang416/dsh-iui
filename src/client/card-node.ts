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
  ConversationNodeDefinitionInput,
} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { BLOCK_TYPES, CARD_LIMITS, type Block, type Placement, type ResolvedCard } from '../catalog/spec.ts'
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
  | { readonly kind: 'call'; readonly callId: string; readonly text: string }
  | { readonly kind: 'result'; readonly callId: string; readonly card: ResolvedCard | undefined }

/** Where the card node stands in Chat. */
interface Place {
  readonly anchorSeq: number
  readonly location: ConversationLocation
}

type CardState =
  | { readonly phase: 'unidentified' }
  | { readonly phase: 'writing'; readonly scan: ScanState; readonly card: ResolvedCard | undefined; readonly place: Place }
  | { readonly phase: 'running'; readonly card: ResolvedCard | undefined; readonly place: Place }
  | { readonly phase: 'settled'; readonly card: ResolvedCard; readonly place: Place }
  | { readonly phase: 'failed' }

const UNIDENTIFIED: CardState = { phase: 'unidentified' }
const FAILED: CardState = { phase: 'failed' }

/**
 * Seq offset that puts a streaming card right after DSH's Tool row, which stands at the call's first live chunk
 * until the Step ends and the live chunks retire. DSH's Assistant row keeps its live place just as long, so every row
 * of the message keeps its order while the calls run one after another.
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
      return { kind: 'call', callId, text: data.arguments }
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
  if (draft.overLimit) return undefined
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
  const spec = title === '' ? { blocks } : { title, blocks }
  return JSON.stringify(spec).length > CARD_LIMITS.chars ? undefined : { spec, placements }
}

function writing(previous: ScanState | undefined, card: ResolvedCard | undefined, text: string, place: Place): CardState {
  const next = scan(previous ?? EMPTY_SCAN, text)
  const isUnchanged = previous !== undefined && next.title === previous.title && next.blocks === previous.blocks && next.overLimit === previous.overLimit
  return { phase: 'writing', scan: next, card: isUnchanged ? card : previewCard(next), place }
}

function startWriting(match: ConversationMatch, text: string): CardState {
  return writing(undefined, undefined, text, { anchorSeq: match.event.seq + AFTER_TOOL_ROW, location: match.location })
}

function advance(state: CardState, match: ConversationMatch): CardState {
  const event = parseEvent(match.event as EventLike)
  if (event === undefined) return state
  switch (event.kind) {
    case 'delta':
      if (state.phase === 'writing') return writing(state.scan, state.card, event.text, state.place)
      return state.phase === 'unidentified' && event.name === TOOL_NAME ? startWriting(match, event.text) : state
    case 'written':
      return state.phase === 'unidentified' && event.name === TOOL_NAME ? startWriting(match, event.text) : state
    case 'call': {
      if (state.phase !== 'unidentified' && state.phase !== 'writing') return state
      const place = state.phase === 'writing' ? state.place : { anchorSeq: match.event.seq, location: match.location }
      return { phase: 'running', card: previewCard(scan(EMPTY_SCAN, event.text)), place }
    }
    case 'result':
      if (state.phase !== 'running') return state
      return event.card === undefined ? FAILED : { phase: 'settled', card: event.card, place: state.place }
  }
}

function isTurnClosed(location: ConversationLocation): boolean {
  return (location.kind === 'step' || location.kind === 'turn') && location.turn.status === 'closed'
}

function shownCard(state: CardState): { readonly card: ResolvedCard; readonly place: Place } | undefined {
  switch (state.phase) {
    case 'unidentified':
    case 'failed':
      return undefined
    case 'writing':
      return state.card === undefined || isTurnClosed(state.place.location) ? undefined : { card: state.card, place: state.place }
    case 'running':
      return state.card === undefined ? undefined : { card: state.card, place: state.place }
    case 'settled':
      return state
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
  const { state } = context
  const shown = state === undefined ? undefined : shownCard(state)
  if (state === undefined || shown === undefined) return hidden(current)
  const isPreview = state.phase !== 'settled'
  const card = isPreview && current != null && isUnchangedInCall(current.data.card, shown.card) ? current.data.card : shown.card
  const { anchorSeq, location } = shown.place
  if (current != null && current.visibility === 'visible' && current.data.card === card
    && current.anchorSeq === anchorSeq && current.location === location) return current
  return {
    key: context.key, kind: CARD_NODE_KIND, id: context.id, target: 'chat', anchorSeq, location,
    visibility: 'visible', groupTree: 'turn', data: current?.data.card === card ? current.data : { callId: context.id, card },
  }
}

function match(event: EventLike): ConversationMatchResult | null {
  const parsed = parseEvent(event)
  // A tool/result does not name its tool, and DSH's assembler throws when a Context gets an update before its start.
  return parsed === undefined ? null : { id: parsed.callId, role: 'start' }
}

/** The card node Definition; its Chat node stands in the Turn, outside the process disclosure. */
export const cardNodeDefinition: ConversationNodeDefinitionInput<CardState> = {
  kind: CARD_NODE_KIND,
  target: 'chat',
  match: { 'assistant/live-chunk': match, 'tool/call': match, 'tool/result': match },
  start: (_context, startMatch) => advance(UNIDENTIFIED, startMatch),
  update: (context, next: ConversationMatch) => advance(context.state, next),
  publication: next => next.event.type === 'assistant/live-chunk' ? 'animation-frame' : 'immediate',
  buildViewNode,
}
