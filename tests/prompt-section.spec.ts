import { Context } from '@deepseek-ai/cordis'
import { createScope } from '@deepseek-ai/dsh-scope'
import { renderPrompt, SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { ToolsService, type ToolRegistry } from '@deepseek-ai/dsh-tools'
import { describe, expect, it } from 'vitest'
import * as plugin from '../src/index.ts'
import { IUI_SECTION } from '../src/prompt.ts'

function nativeRoot(): ToolRegistry {
  const sources: Pick<ToolRegistry, 'get' | 'getAll'>[] = []
  return {
    register: () => { throw new Error('the test root takes registrations only through ctx.tools') },
    include(source) {
      sources.push(source)
      return () => { sources.splice(sources.indexOf(source), 1) }
    },
    get: (name, scope) => sources.map(source => source.get(name, scope)).find(definition => definition !== undefined),
    getAll: scope => sources.flatMap(source => source.getAll(scope)),
  }
}

async function host() {
  const ctx = new Context()
  ctx.provide('sessionProjections', { register: () => Promise.resolve({ stateOf: () => undefined }) })
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(ToolsService)
  ctx.tools.setRoot(nativeRoot())
  await ctx.plugin(plugin, { jev: { enabled: false } })
  return ctx
}

const prompt = async (ctx: Context, scope?: object) => renderPrompt(await ctx.systemPrompt.assemble(scope === undefined ? {} : { scope }))

describe('system prompt section', () => {
  it('is shown only to scopes that can call render_ui', async () => {
    const ctx = await host()
    expect(await prompt(ctx)).toContain(IUI_SECTION)
    const agent = {}
    await ctx.inject(['tools'], (agents) => { createScope(agents, agent).ctx.tools.restrict({ deny: ['render_ui'] }) })
    expect(await prompt(ctx, agent)).not.toContain(IUI_SECTION)
  })

  it('is shown on hosts whose tool registry predates guidance', async () => {
    const ctx = new Context()
    ctx.provide('sessionProjections', { register: () => Promise.resolve({ stateOf: () => undefined }) })
    await ctx.plugin(SystemPrompt, {})
    ctx.provide('tools', { register: () => () => {} })
    await ctx.plugin(plugin, { jev: { enabled: false } })
    expect(await prompt(ctx)).toContain(IUI_SECTION)
  })
})
