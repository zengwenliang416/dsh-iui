/**
 * Incremental reader of `render_ui` argument text as the model writes it: the
 * title as far as it is written, and every element of the top-level `blocks`
 * array whose closing brace has arrived. Reading is a pure step over immutable
 * state, so DSH can rebuild it by replaying the same fragments. It measures all
 * the text written so far, open parts included, as `validateSpec` measures the
 * parsed arguments, and stops once that breaks {@link CARD_LIMITS}.
 */

import { CARD_LIMITS } from '../catalog/spec.ts'

/** What the argument text shows so far. */
export interface Draft {
  /** Decoded title as far as written; undefined until its string opens. */
  readonly title: string | undefined
  /** Every complete object element of `blocks`, in order. */
  readonly blocks: readonly unknown[]
  /** The text written so far already breaks the card limits; reading has stopped. */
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
  /** Decoded text of the member name being read. */
  readonly name: string
  /** Raw text of the open block, from its opening brace; empty between blocks. */
  readonly block: string
  /** Commas read directly inside the `blocks` array; each one starts another entry. */
  readonly commas: number
  /** Raw text of the number being read; empty outside one. */
  readonly number: string
  /** The open string's last character is a high surrogate whose low half has not been read. */
  readonly highSurrogate: boolean
  /** Length of the text read so far as `JSON.stringify` writes it back once parsed; the open number and surrogate are not yet counted. */
  readonly chars: number
}

const NO_BLOCKS: readonly unknown[] = []

/** State before any argument text. */
export const EMPTY_SCAN: ScanState = {
  title: undefined, blocks: NO_BLOCKS, overLimit: false, depth: 0, member: 'other', string: undefined, escape: '', name: '', block: '',
  commas: 0, number: '', highSurrogate: false, chars: 0,
}

const SHORT_ESCAPES: Readonly<Record<string, string>> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }
const UNICODE_ESCAPE_LENGTH = 6
const NUMBER_START = '-0123456789'
const NUMBER_PART = '-+.0123456789eE'
const WHITESPACE = ' \t\n\r'

function decodeEscape(escape: string): string | undefined {
  if (escape.length === 2) return SHORT_ESCAPES[escape[1] as string]
  const code = Number.parseInt(escape.slice(2), 16)
  return Number.isNaN(code) ? undefined : String.fromCharCode(code)
}

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff

function jsonLength(code: number): number {
  if (code === 0x22 || code === 0x5c) return 2
  if (code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d) return 2
  return code < 0x20 || isLowSurrogate(code) ? UNICODE_ESCAPE_LENGTH : 1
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
  let { title, blocks, depth, member, string, escape, name, block, commas, number, highSurrogate, chars } = previous
  let blockFrom = block === '' ? -1 : 0
  const readUnit = (code: number) => {
    if (highSurrogate) {
      highSurrogate = false
      if (isLowSurrogate(code)) {
        chars += 2
        return
      }
      chars += UNICODE_ESCAPE_LENGTH
    }
    if (isHighSurrogate(code)) highSurrogate = true
    else chars += jsonLength(code)
  }
  for (let index = 0; index < fragment.length; index++) {
    const char = fragment[index] as string
    if (string !== undefined) {
      if (escape !== '') {
        escape += char
        if (escape.length === (escape[1] === 'u' ? UNICODE_ESCAPE_LENGTH : 2)) {
          const decoded = decodeEscape(escape)
          if (string === 'title') title += decoded ?? ''
          else if (string === 'name') name += decoded ?? escape
          if (decoded !== undefined) readUnit(decoded.charCodeAt(0))
          escape = ''
        }
      } else if (char === '\\') {
        escape = char
      } else if (char === '"') {
        if (string === 'name') member = name === 'title' || name === 'blocks' ? name : 'other'
        string = undefined
        chars += highSurrogate ? UNICODE_ESCAPE_LENGTH + 1 : 1
        highSurrogate = false
      } else {
        if (string === 'title') title += char
        else if (string === 'name') name += char
        readUnit(fragment.charCodeAt(index))
      }
    } else {
      if (number !== '') {
        if (NUMBER_PART.includes(char)) {
          number += char
          continue
        }
        chars += JSON.stringify(Number(number)).length
        number = ''
      }
      if (char === '"') {
        chars += 1
        string = depth !== 1 ? 'other' : member === 'expect-name' ? 'name' : member === 'title' ? 'title' : 'other'
        if (string === 'name') name = ''
        if (string === 'title') title = ''
      } else if (char === '{' || char === '[') {
        chars += 1
        if (depth === 0 && char === '{') member = 'expect-name'
        if (depth === 1 && member === 'blocks' && char === '{') member = 'other'
        if (depth === 1 && member === 'blocks' && char === '[') [blocks, commas] = [NO_BLOCKS, 0]
        if (depth === 2 && member === 'blocks' && char === '{') blockFrom = index
        depth += 1
        if (depth > CARD_LIMITS.depth) return { ...previous, overLimit: true }
      } else if (char === '}' || char === ']') {
        chars += 1
        depth -= 1
        if (depth === 2 && blockFrom !== -1) {
          const parsed = parseBlock(block + fragment.slice(blockFrom, index + 1))
          if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) blocks = [...blocks, parsed]
          block = ''
          blockFrom = -1
        } else if (depth === 1) {
          member = 'other'
        }
      } else if (char === ',') {
        chars += 1
        if (depth === 1) member = 'expect-name'
        else if (depth === 2 && member === 'blocks' && ++commas === CARD_LIMITS.blocks) return { ...previous, overLimit: true }
      } else if (NUMBER_START.includes(char)) {
        number = char
      } else if (!WHITESPACE.includes(char)) {
        chars += 1
      }
    }
    if (chars > CARD_LIMITS.chars) return { ...previous, overLimit: true }
  }
  if (blockFrom !== -1) block += fragment.slice(blockFrom)
  return { title, blocks, overLimit: false, depth, member, string, escape, name, block, commas, number, highSurrogate, chars }
}
