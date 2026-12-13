/**
 * Incremental reader of `render_ui` argument text as the model writes it: the
 * title as far as it is written, and every element of the top-level `blocks`
 * array whose closing brace has arrived. Reading is a pure step over immutable
 * state, so DSH can rebuild it by replaying the same fragments. It stops at the
 * first sign that the card breaks {@link CARD_LIMITS}, which the tool rejects.
 */

import { CARD_LIMITS } from '../catalog/spec.ts'

/** What the argument text shows so far. */
export interface Draft {
  /** Decoded title as far as written; undefined until its string opens. */
  readonly title: string | undefined
  /** Every complete object element of `blocks`, in order. */
  readonly blocks: readonly unknown[]
  /** The text already holds more blocks or deeper nesting than the card limits allow; reading has stopped. */
  readonly overLimit: boolean
}

type Member = 'expect-name' | 'title' | 'blocks' | 'other'

/** Reader position after some prefix of the argument text. */
export interface ScanState extends Draft {
  /** Open objects and arrays. */
  readonly depth: number
  readonly member: Member
  /** The open string: a member name, the title value, or any other string; undefined between tokens. */
  readonly string: 'name' | 'title' | 'other' | undefined
  /** The escape sequence read so far inside the open string, from its backslash; empty outside one. */
  readonly escape: string
  /** Raw text of the member name being read. */
  readonly name: string
  /** Raw text of the open block, from its opening brace; empty between blocks. */
  readonly block: string
}

/** State before any argument text. */
export const EMPTY_SCAN: ScanState = {
  title: undefined, blocks: [], overLimit: false, depth: 0, member: 'other', string: undefined, escape: '', name: '', block: '',
}

const SHORT_ESCAPES: Readonly<Record<string, string>> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }
const UNICODE_ESCAPE_LENGTH = 6

function decodeEscape(escape: string): string {
  if (escape.length === 2) return SHORT_ESCAPES[escape[1] as string] ?? ''
  const code = Number.parseInt(escape.slice(2), 16)
  return Number.isNaN(code) ? '' : String.fromCharCode(code)
}

function parseBlock(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch (_error) {
    // SyntaxError: the model wrote a block that is not JSON; the tool rejects the call, and the preview leaves the block out.
    return undefined
  }
}

/**
 * Read one more fragment of argument text. Each character is examined once; a block is parsed once, when it closes.
 * @param previous - State after the text before this fragment.
 * @param fragment - Next argument text.
 * @returns State after the fragment; its `blocks` list keeps its identity when the fragment closes no block.
 */
export function scan(previous: ScanState, fragment: string): ScanState {
  if (previous.overLimit) return previous
  let { title, blocks, depth, member, string, escape, name, block } = previous
  let blockFrom = block === '' ? -1 : 0
  for (let index = 0; index < fragment.length; index++) {
    const char = fragment[index] as string
    if (string !== undefined) {
      if (escape !== '') {
        escape += char
        if (string !== 'title' || escape.length === UNICODE_ESCAPE_LENGTH || (escape.length === 2 && char !== 'u')) {
          if (string === 'title') title += decodeEscape(escape)
          else if (string === 'name') name += escape
          escape = ''
        }
      } else if (char === '\\') {
        escape = char
      } else if (char === '"') {
        if (string === 'name') member = name === 'title' || name === 'blocks' ? name : 'other'
        string = undefined
      } else if (string === 'title') {
        title += char
      } else if (string === 'name') {
        name += char
      }
      continue
    }
    if (char === '"') {
      string = depth !== 1 ? 'other' : member === 'expect-name' ? 'name' : member === 'title' ? 'title' : 'other'
      if (string === 'name') name = ''
      if (string === 'title') title = ''
    } else if (char === '{' || char === '[') {
      if (depth === 0 && char === '{') member = 'expect-name'
      if (depth === 1 && member === 'blocks' && char === '{') member = 'other'
      if (depth === 2 && member === 'blocks' && char === '{') blockFrom = index
      depth += 1
      if (depth > CARD_LIMITS.depth) return { ...previous, overLimit: true }
    } else if (char === '}' || char === ']') {
      depth -= 1
      if (depth === 2 && blockFrom !== -1) {
        if (blocks.length === CARD_LIMITS.blocks) return { ...previous, overLimit: true }
        const parsed = parseBlock(block + fragment.slice(blockFrom, index + 1))
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) blocks = [...blocks, parsed]
        block = ''
        blockFrom = -1
      } else if (depth === 1) {
        member = 'other'
      }
    } else if (char === ',' && depth === 1) {
      member = 'expect-name'
    }
  }
  if (blockFrom !== -1) block += fragment.slice(blockFrom)
  return { title, blocks, overLimit: false, depth, member, string, escape, name, block }
}
