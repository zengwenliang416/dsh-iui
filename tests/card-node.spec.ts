import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { ChatNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { ConversationNodeDefinitionInput, ConversationViewNode } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { ConversationNodeAssembler } from '@deepseek-ai/dsh-client-ui-conversation/src/client/conversation/assembler.ts'
import { ConversationEventRegistry } from '@deepseek-ai/dsh-client-ui-conversation/src/client/conversation/event-registry.ts'
import type { ResolvedCard } from '../src/catalog/spec.ts'
import { validateSpec } from '../src/catalog/validate.ts'
import { cardNodeDefinition } from '../src/client/card-node.ts'

type CardNode = ChatNode<'dsh-iui-card'>
type Entry = Parameters<ConversationNodeAssembler['append']>[0]

const ATTEMPT = 'attempt-1'
const CALL = 'call-1'

const spec = {
  title: '护照办理 🛂',
  blocks: [
    { type: 'summary', text: '先预约，再到窗口办理。' },
    { type: 'steps', steps: [{ title: '预约' }, { title: '取号' }, { title: '拍照' }] },
    { type: 'notice', tone: 'info', text: '费用 120 元。' },
  ],
}
const blockTexts = spec.blocks.map(block => JSON.stringify(block, null, 1))
const titleText = JSON.stringify(spec.title).replace('🛂', '\\ud83d\\udec2')
const blockEnds = blockTexts.map((_, index) => `{ "title": ${titleText}, "blocks": [ ${blockTexts.slice(0, index + 1).join(' , ')}`.length)
const argumentsText = `{ "title": ${titleText}, "blocks": [ ${blockTexts.join(' , ')} ] }`
const DELTA = 1
const rulesCard: ResolvedCard = {
  spec: spec as ResolvedCard['spec'],
  placements: [{ component: 'callout', source: 'rules' }, { component: 'stepper', source: 'rules' }, { component: 'inline', source: 'rules' }],
}
const jevCard: ResolvedCard = {
  spec: spec as ResolvedCard['spec'],
  placements: [{ component: 'card', source: 'jev', confidence: 0.9 }, { component: 'numbered-list', source: 'jev', confidence: 0.8 }, { component: 'banner', source: 'jev', confidence: 0.7 }],
}

function session() {
  const events = new ConversationEventRegistry(new Context())
  events.register(cardNodeDefinition as ConversationNodeDefinitionInput)
  const published = new Map<string, ConversationViewNode>()
  const views = {
    entries: () => [{
      target: 'chat',
      create: () => ({
        empty: undefined,
        replace: ({ nodes }: { nodes: readonly ConversationViewNode[] }) => {
          published.clear()
          for (const node of nodes) published.set(node.key, node)
        },
        apply: ({ upserts }: { upserts: readonly ConversationViewNode[] }) => {
          for (const node of upserts) published.set(node.key, node)
        },
      }),
    }],
  }
  const assembler = new ConversationNodeAssembler(events, views)
  assembler.activateTarget('chat')
  return {
    assembler,
    card: () => [...published.values()].find(node => node.kind === 'dsh-iui-card') as CardNode | undefined,
    append(...entries: Entry[]) {
      for (const entry of entries) assembler.append(entry)
      assembler.flush()
    },
    settle(entry?: Entry) {
      assembler.settleAssistant(ATTEMPT as never, entry as never)
      assembler.flush()
    },
  }
}

function durable(seq: number, type: string, data: object, surfaceOp?: unknown): Entry {
  return { type: 'durable', event: { type, seq, time: seq, data, ...surfaceOp === undefined ? {} : { surfaceOp } } } as unknown as Entry
}

function chunk(seq: number, data: object, step = 1, attemptId = ATTEMPT): Entry {
  return { type: 'transient', event: { type: 'assistant/live-chunk', seq, time: seq, data: { attemptId, turn: 1, step, chunk: data } } } as unknown as Entry
}

// DSH numbers the k-th live chunk after durable seq 2 as 3 - 1 / (k + 1) (dsh-api-session-controller, client/sessions/assistant-stream.ts).
const liveSeq = (k: number) => 3 - 1 / (k + 1)

function deltas(text: string, name: string, size = DELTA): Entry[] {
  const entries: Entry[] = []
  for (let at = 0, k = 1; at < text.length; at += size, k++) {
    entries.push(chunk(liveSeq(k), { type: 'tool-call-delta', index: 1, id: CALL, ...at === 0 ? { name } : {}, argumentsDelta: text.slice(at, at + size) }))
  }
  return entries
}

const opening = [durable(1, 'turn/start', { turn: 1 }), durable(2, 'step/start', { turn: 1, step: 1 })]
const message = durable(3, 'assistant/message', { turn: 1, step: 1, message: { role: 'assistant', content: [] }, stream: [] }, 'append')
const call = (name = 'render_ui', text = argumentsText) => durable(4, 'tool/call', { turn: 1, step: 1, callId: CALL, name, arguments: text }, 'append')
const result = (meta: unknown, isError = false) => durable(5, 'tool/result', {
  turn: 1, step: 1, meta, message: { role: 'tool', source: { callId: CALL }, isError, content: [{ type: 'text', text: isError ? 'blocks[1] is invalid' : 'Card shown.' }] },
}, 'append')
const compactionCopy = durable(8, 'tool/result', {
  turn: 1, step: 1, message: { role: 'tool', source: { callId: CALL }, content: [{ type: 'text', text: '[elided]' }] },
}, { op: 'replace', startSeq: 5, endSeq: 5 })
const closing = [durable(6, 'step/end', { turn: 1, step: 1 }), durable(7, 'turn/end', { turn: 1, reason: { kind: 'completed' } })]

function shown(node: CardNode | undefined) {
  return node?.visibility === 'visible'
    ? { title: node.data.card.spec.title, components: node.data.card.placements.map(placement => placement.component), anchorSeq: node.anchorSeq, groupTree: node.groupTree }
    : undefined
}

describe('card node over DSH Conversation events', () => {
  it('streams the title and each closed block, keeps its place until the live chunks retire, and ends on the validated card', () => {
    const chat = session()
    chat.append(...opening)
    const firstSeq = liveSeq(1)
    const drawn: (string | undefined)[][] = []
    let previous: CardNode | undefined
    for (const [index, entry] of deltas(argumentsText, 'render_ui').entries()) {
      chat.append(entry)
      const node = chat.card()
      const fed = (index + 1) * DELTA
      if (node === undefined) {
        expect(fed).toBeLessThanOrEqual(argumentsText.indexOf('护'))
        continue
      }
      expect({ anchorSeq: node.anchorSeq, groupTree: node.groupTree, visibility: node.visibility }).toEqual({ anchorSeq: firstSeq + 1e-9, groupTree: 'turn', visibility: 'visible' })
      expect(spec.title.startsWith(node.data.card.spec.title ?? '')).toBe(true)
      expect(node.data.card.spec.title).not.toMatch(/[\ud800-\udbff]$/u)
      expect(node.data.card.spec.blocks).toEqual(spec.blocks.slice(0, blockEnds.filter(blockEnd => blockEnd <= fed).length))
      if (previous !== undefined && node.data.card.spec.title === previous.data.card.spec.title && node.data.card.spec.blocks.length === previous.data.card.spec.blocks.length) {
        expect(node).toBe(previous)
      }
      drawn.push(node.data.card.placements.map(placement => placement.component))
      previous = node
    }
    expect([...new Set(drawn.map(components => components.join()))]).toEqual(['', 'callout', 'callout,stepper', 'callout,stepper,inline'])
    expect(shown(chat.card())).toEqual({ title: spec.title, components: ['callout', 'stepper', 'inline'], anchorSeq: firstSeq + 1e-9, groupTree: 'turn' })
    const streamed = chat.card()!.data.card

    chat.append(chunk(liveSeq(1000), { type: 'block-end', index: 1, block: { type: 'tool-call', id: CALL, name: 'render_ui', arguments: argumentsText } }))
    expect(chat.card()).toBe(previous)
    chat.append(call())
    expect(shown(chat.card())?.anchorSeq).toBe(firstSeq + 1e-9)
    expect(chat.card()!.data.card).toBe(streamed)
    chat.settle(message)
    expect(shown(chat.card())?.anchorSeq).toBe(4)
    expect(chat.card()!.data.card).toBe(streamed)
    chat.append(result(rulesCard))
    expect(chat.card()!.data.card).toBe(rulesCard)
    chat.append(...closing)
    expect(shown(chat.card())).toEqual({ title: spec.title, components: ['callout', 'stepper', 'inline'], anchorSeq: 4, groupTree: 'turn' })
  })

  it('shows the first block before the rest of the blocks array is written', () => {
    const chat = session()
    chat.append(...opening, ...deltas(argumentsText.slice(0, blockEnds[0]), 'render_ui'))
    expect(shown(chat.card())?.components).toEqual(['callout'])
  })

  it('builds the same card from tool/call and tool/result when a Session is replayed', () => {
    const chat = session()
    chat.assembler.replaceWindow([...opening, message, call(), result(jevCard), ...closing], false)
    chat.assembler.flush()
    const node = chat.card()!
    expect(shown(node)).toEqual({ title: spec.title, components: ['card', 'numbered-list', 'banner'], anchorSeq: 4, groupTree: 'turn' })
    expect(node.data).toEqual({ callId: CALL, card: jevCard })
  })

  it('swaps in the components Jev chose once the result arrives', () => {
    const chat = session()
    chat.append(...opening, ...deltas(argumentsText, 'render_ui'), call())
    expect(shown(chat.card())?.components).toEqual(['callout', 'stepper', 'inline'])
    chat.append(result(jevCard))
    expect(shown(chat.card())).toEqual({ title: spec.title, components: ['card', 'numbered-list', 'banner'], anchorSeq: liveSeq(1) + 1e-9, groupTree: 'turn' })
  })

  it('previews the blocks member the tool reads and ends on the validated card object', () => {
    const read = (chapter: string) => ({ type: 'summary', text: `Read chapter ${chapter}.` })
    const text = `{"title": "Reading", "blocks": [${JSON.stringify(read('one'))}], "\\u0062locks": [${JSON.stringify(read('two'))}], "note": "x"}`
    const validated = { spec: JSON.parse(text) as ResolvedCard['spec'], placements: [{ component: 'callout', source: 'rules' }] } satisfies ResolvedCard
    expect(validated.spec.blocks).toEqual([read('two')])
    const chat = session()
    chat.append(...opening, ...deltas(text, 'render_ui', 5), call('render_ui', text))
    expect(chat.card()!.data.card.spec).toEqual({ title: 'Reading', blocks: [read('two')] })
    chat.append(result(validated))
    expect(chat.card()!.data.card).toBe(validated)
  })

  it('draws the card of a render_ui call whose id another tool used before, live and on replay', () => {
    const other = (seq: number, type: string, data: object) => durable(seq, type, { turn: 1, step: 1, ...data }, 'append')
    const before = [
      ...opening,
      other(3, 'tool/call', { callId: CALL, name: 'read_file', arguments: '{"path": "a.txt"}' }),
      other(4, 'tool/result', { meta: { lines: 1 }, message: { role: 'tool', source: { callId: CALL }, content: [{ type: 'text', text: 'a' }] } }),
      durable(5, 'step/end', { turn: 1, step: 1 }),
      durable(6, 'step/start', { turn: 1, step: 2 }),
    ]
    const ours = (seq: number, type: string, data: object) => durable(seq, type, { turn: 1, step: 2, ...data }, 'append')
    const after = [
      ours(7, 'tool/call', { callId: CALL, name: 'render_ui', arguments: argumentsText }),
      ours(8, 'tool/result', { meta: jevCard, message: { role: 'tool', source: { callId: CALL }, content: [{ type: 'text', text: 'Card shown.' }] } }),
      durable(9, 'step/end', { turn: 1, step: 2 }),
    ]
    const replayed = session()
    replayed.assembler.replaceWindow([...before, ...after], false)
    replayed.assembler.flush()
    expect(shown(replayed.card())).toEqual({ title: spec.title, components: ['card', 'numbered-list', 'banner'], anchorSeq: 7, groupTree: 'turn' })

    const live = session()
    live.append(...before)
    const firstSeq = 7 - 1 / 2
    live.append(chunk(firstSeq, { type: 'tool-call-delta', index: 0, id: CALL, name: 'render_ui', argumentsDelta: argumentsText }, 2, 'attempt-2'))
    expect(shown(live.card())).toEqual({ title: spec.title, components: ['callout', 'stepper', 'inline'], anchorSeq: firstSeq + 1e-9, groupTree: 'turn' })
    live.append(...after)
    live.assembler.settleAssistant('attempt-2' as never)
    live.assembler.flush()
    expect(shown(live.card())).toEqual({ title: spec.title, components: ['card', 'numbered-list', 'banner'], anchorSeq: 7, groupTree: 'turn' })
  })

  it('previews a card only while what is written stays within the card limits the tool enforces', () => {
    const summary = (text: string, extra?: unknown) => ({ type: 'summary', text, ...extra === undefined ? {} : { extra } })
    const card = (blocks: readonly object[]) => JSON.stringify({ title: 'Limits', blocks })
    const nested = (levels: number) => JSON.parse(`${'['.repeat(levels)}${']'.repeat(levels)}`) as unknown
    const sized = (chars: number) => card([summary('x'.repeat(chars - card([summary('')]).length))])
    const noted = (note: string) => JSON.stringify({ title: 'Limits', blocks: [summary('x')], note })
    const unread = (chars: number) => noted('x'.repeat(chars - noted('').length))
    const texts = {
      'ten blocks': [true, card(Array.from({ length: 10 }, () => summary('x')))],
      'eleven blocks': [false, card(Array.from({ length: 11 }, () => summary('x')))],
      'ten blocks and an eleventh entry that is not an object': [false, card([...Array.from({ length: 10 }, () => summary('x')), 'x' as never])],
      'eleven blocks under an escaped member name': [false, card(Array.from({ length: 11 }, () => summary('x'))).replace('"blocks"', '"\\u0062locks"')],
      '32 levels': [true, card([summary('x', nested(29))])],
      '33 levels': [false, card([summary('x', nested(30))])],
      '32768 characters': [true, sized(32_768)],
      '32769 characters': [false, sized(32_769)],
      '32768 characters written as \\u escapes': [true, sized(32_768).replace(/x/gu, '\\u0078')],
      '32769 characters in a member the card does not draw': [false, unread(32_769)],
    } as const
    const outcome = Object.entries(texts).map(([label, [, text]]) => {
      const chat = session()
      chat.append(...opening, ...deltas(text, 'render_ui', 997))
      const writing = chat.card()?.visibility === 'visible'
      chat.append(call('render_ui', text))
      return { label, valid: validateSpec(JSON.parse(text) as never).length === 0, writing, running: chat.card()?.visibility === 'visible' }
    })
    expect(outcome).toEqual(Object.entries(texts).map(([label, [valid]]) => ({ label, valid, writing: valid, running: valid })))
  })

  it('stops showing a card once the text written so far, its open block included, passes the card limits', () => {
    const head = '{"title":"Long","blocks":[{"type":"summary","text":"Kept."},{"type":"text","markdown":"'
    const chat = session()
    chat.append(...opening, ...deltas(`${head}${'a'.repeat(32_768 - head.length)}`, 'render_ui', 997))
    expect(shown(chat.card())?.components).toEqual(['callout'])
    chat.append(chunk(liveSeq(1000), { type: 'tool-call-delta', index: 1, id: CALL, argumentsDelta: 'a' }))
    expect(chat.card()?.visibility).toBe('hidden')
    chat.append(chunk(liveSeq(1001), { type: 'tool-call-delta', index: 1, id: CALL, argumentsDelta: `${'a'.repeat(200_000)}"}]}` }))
    expect(chat.card()?.visibility).toBe('hidden')
  })

  it('draws nothing for another tool, live or replayed', () => {
    const live = session()
    live.append(...opening, ...deltas('{"path": "/tmp/title.txt", "blocks": [{"type": "summary", "text": "x"}]}', 'read_file'), call('read_file'), result({ spec: { blocks: [] }, placements: [] }))
    expect(live.card()).toBeUndefined()
    const replayed = session()
    replayed.assembler.replaceWindow([...opening, call('read_file'), result(undefined), ...closing], false)
    replayed.assembler.flush()
    expect(replayed.card()).toBeUndefined()
  })

  it('hides a half-written card when generation stops before the call is made', () => {
    const chat = session()
    const half = argumentsText.slice(0, argumentsText.indexOf('"notice"'))
    chat.append(...opening, ...deltas(half, 'render_ui'))
    expect(shown(chat.card())?.components).toEqual(['callout', 'stepper'])
    chat.append(...closing)
    expect(chat.card()?.visibility).toBe('hidden')
    chat.settle(durable(3, 'assistant/message', { turn: 1, step: 1, message: { role: 'assistant', content: [] }, stream: [], interrupted: true }, 'append'))
    expect(chat.card()?.visibility).toBe('hidden')
  })

  it('hides the card when the tool reports an error, and shows nothing for that call on replay', () => {
    const chat = session()
    chat.append(...opening, ...deltas(argumentsText, 'render_ui'), call())
    expect(chat.card()?.visibility).toBe('visible')
    chat.append(result(undefined, true))
    expect(chat.card()?.visibility).toBe('hidden')
    const replayed = session()
    replayed.assembler.replaceWindow([...opening, message, call(), result(undefined, true), ...closing], false)
    replayed.assembler.flush()
    expect(replayed.card()).toBeUndefined()
  })

  it('keeps a settled card when a replacing copy of its result arrives', () => {
    const chat = session()
    chat.assembler.replaceWindow([...opening, message, call(), result(rulesCard)], false)
    chat.assembler.flush()
    chat.append(compactionCopy)
    expect(shown(chat.card())?.components).toEqual(['callout', 'stepper', 'inline'])
  })

  it('takes no result from a compaction copy, so a window holding the copy but not the result still shows the card', () => {
    const chat = session()
    chat.assembler.replaceWindow([...opening, message, call(), compactionCopy], false)
    chat.assembler.flush()
    expect(shown(chat.card())).toEqual({ title: spec.title, components: ['callout', 'stepper', 'inline'], anchorSeq: 4, groupTree: 'turn' })
  })

  it('hides a card whose live chunks retire before its call is stored, as when a failed attempt is retried', () => {
    const chat = session()
    chat.append(...opening, ...deltas(argumentsText, 'render_ui', 7))
    expect(chat.card()?.visibility).toBe('visible')
    chat.settle()
    expect(chat.card()?.visibility).toBe('hidden')
  })

  it('hides a card nested thousands of levels deep through the whole call without failing', () => {
    const nested = `${'['.repeat(9000)}${']'.repeat(9000)}`
    const text = `{"title": "Deep", "blocks": [{"type": "summary", "text": "Nested.", "extra": ${nested}}]}`
    const chat = session()
    const [first, ...rest] = deltas(text, 'render_ui', 40)
    chat.append(...opening, first as Entry)
    expect(shown(chat.card())?.title).toBe('Deep')
    chat.append(...rest, call('render_ui', text))
    expect(chat.card()?.visibility).toBe('hidden')
    chat.settle(message)
    chat.append(result(undefined, true))
    expect(chat.card()?.visibility).toBe('hidden')
  })

  it('previews only blocks the rules can place and never throws on what the model writes', () => {
    const chat = session()
    const text = '{"title": "Mixed", "blocks": [{"type": "summary"}, {"type": "unknown", "text": "x"}, "text", {"type": "summary", "text": "Kept."}, {"type": "steps", "steps": 3}, {"broken": }]}'
    chat.append(...opening, ...deltas(text, 'render_ui', 3))
    expect(chat.card()!.data.card.spec.blocks).toEqual([{ type: 'summary', text: 'Kept.' }])
    chat.append(call('render_ui', text.slice(0, 20)))
    expect(shown(chat.card())).toEqual({ title: 'Mixed', components: [], anchorSeq: liveSeq(1) + 1e-9, groupTree: 'turn' })
  })
})
