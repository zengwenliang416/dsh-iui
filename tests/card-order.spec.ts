import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { ConversationNodeDefinitionInput } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { ConversationNodeAssembler } from '@deepseek-ai/dsh-client-ui-conversation/src/client/conversation/assembler.ts'
import { ConversationEventRegistry } from '@deepseek-ai/dsh-client-ui-conversation/src/client/conversation/event-registry.ts'
import { registerConversationNodes } from '@deepseek-ai/dsh-client-ui-chat/src/client/conversation-nodes/register.ts'
import type { ResolvedCard } from '../src/catalog/spec.ts'
import { cardNodeDefinition } from '../src/client/card-node.ts'

type Entry = Parameters<ConversationNodeAssembler['append']>[0]
interface Grouped {
  readonly entries: readonly { readonly kind: string; readonly key: string }[]
}
interface Snapshot {
  readonly nodes: { get(key: string): { readonly kind: string; readonly id: string; readonly data: unknown } | undefined }
}

const ATTEMPT = 'attempt-1'
const REPLY = 'Two cards follow.'
const ANSWER = 'Both cards are above.'

function chatRows() {
  const events = new ConversationEventRegistry(new Context())
  const views: unknown[] = []
  const groups: { readonly target: string }[] = []
  registerConversationNodes({ uiConversation: { events, views: { register: (view: unknown) => views.push(view) }, groups: { register: (group: { target: string }) => groups.push(group) } } } as never)
  events.register(cardNodeDefinition as ConversationNodeDefinitionInput)
  const assembler = new ConversationNodeAssembler(events, { entries: () => views as never }, {
    entries: () => groups as never, forTarget: target => groups.find(group => group.target === target) as never,
  })
  assembler.activateTarget('chat')
  const rows = () => {
    const snapshot = assembler.get('chat' as never) as unknown as Snapshot
    const grouped = assembler.grouped('chat') as unknown as Grouped
    return grouped.entries.flatMap((entry) => {
      if (entry.kind === 'group') return []
      const node = snapshot.nodes.get(entry.key)
      if (node?.kind === 'dsh-iui-card') return [`card ${node.id}`]
      if (node?.kind !== 'assistant-step') return []
      const text = JSON.stringify(node.data)
      return text.includes(REPLY) ? ['reply'] : text.includes(ANSWER) ? ['answer'] : []
    })
  }
  return {
    rows,
    append(...entries: Entry[]) {
      for (const entry of entries) assembler.append(entry)
      assembler.flush()
    },
    retire() {
      assembler.settleAssistant(ATTEMPT as never)
      assembler.flush()
    },
    replay(entries: readonly Entry[]) {
      assembler.replaceWindow(entries, false)
      assembler.flush()
    },
  }
}

function durable(seq: number, type: string, data: object): Entry {
  return { type: 'durable', event: { type, seq, time: seq, data, surfaceOp: 'append' } } as unknown as Entry
}

let liveIndex = 0
function chunk(data: object): Entry {
  liveIndex += 1
  return { type: 'transient', event: { type: 'assistant/live-chunk', seq: 3 - 1 / (liveIndex + 1), time: liveIndex, data: { attemptId: ATTEMPT, turn: 1, step: 1, chunk: data } } } as unknown as Entry
}

const cards = ['A', 'B', 'C'].map(id => ({
  id,
  text: JSON.stringify({ title: `Card ${id}`, blocks: [{ type: 'summary', text: `Card ${id} says hello.` }] }),
  card: { spec: { title: `Card ${id}`, blocks: [{ type: 'summary', text: `Card ${id} says hello.` }] }, placements: [{ component: 'card', source: 'jev', confidence: 0.9 }] } as ResolvedCard,
}))

function streamed(): Entry[] {
  liveIndex = 0
  const live = [
    chunk({ type: 'block-start', index: 0, blockType: 'text' }),
    chunk({ type: 'text-delta', index: 0, text: REPLY }),
    chunk({ type: 'block-end', index: 0, block: { type: 'text', text: REPLY } }),
  ]
  for (const [offset, { id, text }] of cards.entries()) {
    const index = offset + 1
    live.push(chunk({ type: 'block-start', index, blockType: 'tool-call' }))
    for (let at = 0; at < text.length; at += 8) {
      live.push(chunk({ type: 'tool-call-delta', index, id, ...at === 0 ? { name: 'render_ui' } : {}, argumentsDelta: text.slice(at, at + 8) }))
    }
    live.push(chunk({ type: 'block-end', index, block: { type: 'tool-call', id, name: 'render_ui', arguments: text } }))
  }
  return live
}

const opening = [durable(1, 'turn/start', { turn: 1 }), durable(2, 'step/start', { turn: 1, step: 1 })]
const message = durable(3, 'assistant/message', {
  turn: 1, step: 1, stream: [],
  message: { role: 'assistant', content: [{ type: 'text', text: REPLY }, ...cards.map(({ id, text }) => ({ type: 'tool-call', id, name: 'render_ui', arguments: text }))] },
})
const calls = cards.flatMap(({ id, text, card }, offset) => [
  durable(4 + offset * 2, 'tool/call', { turn: 1, step: 1, callId: id, name: 'render_ui', arguments: text }),
  durable(5 + offset * 2, 'tool/result', { turn: 1, step: 1, meta: card, message: { role: 'tool', source: { callId: id }, content: [{ type: 'text', text: 'Card shown.' }] } }),
])
const stepEnd = durable(10, 'step/end', { turn: 1, step: 1 })
const answerStep = [
  durable(11, 'step/start', { turn: 1, step: 2 }),
  durable(12, 'assistant/message', { turn: 1, step: 2, stream: [], message: { role: 'assistant', content: [{ type: 'text', text: ANSWER }] } }),
  durable(13, 'step/end', { turn: 1, step: 2 }),
  durable(14, 'turn/end', { turn: 1, reason: { kind: 'completed' } }),
]

describe('card order among DSH Chat rows', () => {
  it('keeps several render_ui cards of one message in call order from the first delta through replay', () => {
    const chat = chatRows()
    const seen: string[][] = []
    chat.append(...opening, ...streamed())
    seen.push(chat.rows())
    chat.append(message)
    seen.push(chat.rows())
    for (const entry of calls) {
      chat.append(entry)
      seen.push(chat.rows())
    }
    chat.append(stepEnd)
    chat.retire()
    seen.push(chat.rows())
    chat.append(...answerStep)
    seen.push(chat.rows())
    const replayed = chatRows()
    replayed.replay([...opening, message, ...calls, stepEnd, ...answerStep])
    seen.push(replayed.rows())

    const final = ['reply', 'card A', 'card B', 'card C', 'answer']
    for (const rows of seen) expect(rows).toEqual(final.filter(row => rows.includes(row)))
    expect(seen.at(0)).toEqual(['reply', 'card A', 'card B', 'card C'])
    expect(seen.at(-1)).toEqual(final)
  })
})
