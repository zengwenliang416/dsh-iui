/**
 * Jev component decisions: one System One request with one Choice question per
 * block, whose criteria are the catalog's component descriptions.
 */

import { COMPONENTS, type Block } from '../catalog/spec.ts'

/** Resolved Jev settings; the API key comes from the environment, never from configuration files. */
export interface JevSettings {
  readonly endpoint: string
  readonly model: string
  readonly apiKey: string
  readonly timeoutMs: number
}

/** One Choice answer as returned by System One. */
export interface JevChoice {
  readonly choice: string
  readonly confidence: number
}

/** Approximate bound on the state's JSON: Jev sees the card content, not the whole conversation. */
const MAX_STATE_CHARS = 6_000

/** Ever tighter limits on text length and list length. */
const CLIPS = [{ text: 400, items: 60 }, { text: 160, items: 20 }, { text: 60, items: 8 }, { text: 20, items: 3 }] as const

type Clip = (typeof CLIPS)[number]

function clip(value: unknown, limit: Clip): unknown {
  if (typeof value === 'string') return value.length > limit.text ? `${value.slice(0, limit.text)}…` : value
  if (Array.isArray(value)) {
    const kept = value.slice(0, limit.items).map(item => clip(item, limit))
    return value.length > limit.items ? [...kept, `… ${String(value.length - limit.items)} more`] : kept
  }
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clip(item, limit)]))
  return value
}

/**
 * One block shortened to its share of the state.
 * @param block - Validated block.
 * @param chars - The block's share of {@link MAX_STATE_CHARS}.
 * @returns The block at the loosest limit that fits, else at the tightest limit, which may exceed `chars`.
 */
function fit(block: Block, chars: number): unknown {
  const clipped = CLIPS.map(limit => clip(block, limit))
  return clipped.find(value => JSON.stringify(value).length <= chars) ?? clipped.at(-1)
}

function question(block: Block, index: number): { type: 'choice'; instructions: string; criteria: Record<string, string> } {
  return {
    type: 'choice',
    instructions: `Which component presents blocks[${String(index)}], a ${block.type} block, best for a reader of this answer?`,
    criteria: { ...COMPONENTS[block.type] },
  }
}

function isChoice(value: unknown, allowed: readonly string[]): value is JevChoice {
  if (typeof value !== 'object' || value === null) return false
  const { choice, confidence } = value as { choice?: unknown; confidence?: unknown }
  return typeof choice === 'string' && allowed.includes(choice) && typeof confidence === 'number' && Number.isFinite(confidence)
}

/**
 * Ask Jev for one component per block.
 * @param settings - Endpoint, model, key, and timeout.
 * @param title - Card title, part of the decision state.
 * @param blocks - Validated blocks in card order.
 * @param signal - Caller cancellation.
 * @returns One answer per block, or undefined for a block whose answer is missing or invalid.
 * @throws When the request fails, times out, or returns a non-success status.
 */
export async function askJev(
  settings: JevSettings, title: string | undefined, blocks: readonly Block[], signal: AbortSignal,
): Promise<(JevChoice | undefined)[]> {
  const share = Math.floor(MAX_STATE_CHARS / blocks.length)
  const state = { title: title ?? null, blocks: blocks.map(block => fit(block, share)) }
  const questions = Object.fromEntries(blocks.map((block, index) => [`block_${String(index)}`, question(block, index)]))
  const response = await fetch(settings.endpoint, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: settings.model, state, questions }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(settings.timeoutMs)]),
  })
  if (!response.ok) throw new Error(`Jev request failed with HTTP ${String(response.status)}`)
  const body = await response.json() as { answers?: Record<string, unknown> }
  return blocks.map((block, index) => {
    const answer = body.answers?.[`block_${String(index)}`]
    return isChoice(answer, Object.keys(COMPONENTS[block.type])) ? answer : undefined
  })
}
