// Rewrite the README section between the showcase markers: one subsection per block type with when the model
// uses it and the render_ui call that shows it, taken from the examples in src/prompt.ts.
// Usage: node scripts/showcase.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { tsImport } from 'tsx/esm/api'

const { BLOCK_GUIDES } = await tsImport('../src/prompt.ts', import.meta.url)
const { BLOCK_TYPES } = await tsImport('../src/catalog/spec.ts', import.meta.url)

/** One sentence per block type on when the model uses it. */
const USE_CASES = {
  summary: '卡片开头的一句结论，配几条支撑要点。',
  notice: '读者不能漏看的风险、注意事项或已验证的结果。',
  comparison: '在同一组属性上比较几个选项，比如套餐、方案或型号。',
  choice: '在几个互斥的选项里挑一个，每个选项附带解释；设置正确答案后就是一道测验。',
  calculator: '用户给了数字，读者想调整输入并实时看到结果。',
  steps: '有先后顺序的操作步骤。',
  metrics: '读者一眼就要看到的几个关键数字或进度。',
  checklist: '读者要逐项完成或核对的事项，勾选只留在卡片里。',
  faq: '读者接下来可能会问的问题和各自独立的回答。',
  sections: '同一主题的几种讲法，比如简版和详版，读者一次看一种。',
  chart: '对话里或可靠来源中的一组数字，用来看趋势或对比。',
  code: '读者要复制或研究的代码。',
  quote: '带出处的原话引用。',
  tags: '分类、属性或状态标签。',
  text: '放在交互块旁边、卡片里需要的一段说明。',
  timeline: '按时间先后排列的事件或计划。',
  tree: '大纲、组织结构或目录这样的层级。',
  gallery: '几个同类的并列示例或案例，每个都能单独看懂。',
  glossary: '读者可能不认识的术语和定义。',
  shortcuts: '键盘快捷键和它们的作用。',
  sources: '回答用到的来源，点击后在浏览器新标签页打开。',
  status: '多项检查、服务或任务各自的状态。',
  timer: '读者限时练习时用的倒计时或计时器。',
  people: '涉及的人和各自的角色。',
  calendar: '落在具体日期上的计划或日程。',
}

const missing = BLOCK_TYPES.filter(type => USE_CASES[type] === undefined)
if (missing.length > 0) throw new Error(`showcase.mjs: no use case for ${missing.join(', ')}`)
const readmeUrl = new URL('../README.md', import.meta.url)
const readme = readFileSync(readmeUrl, 'utf8')
const markers = /(<!-- showcase:start -->\n)[\s\S]*?(<!-- showcase:end -->)/
if (!markers.test(readme)) throw new Error('showcase.mjs: README.md has no showcase markers')
const sections = BLOCK_TYPES.map(type => [
  `### ${type}`, '', USE_CASES[type], '',
  '<details><summary>render_ui 调用示例</summary>', '', '```json', JSON.stringify({ blocks: [BLOCK_GUIDES[type].example] }, null, 2), '```', '', '</details>', '',
].join('\n'))
writeFileSync(readmeUrl, readme.replace(markers, (_match, start, end) => `${start}\n${sections.join('\n')}\n${end}`))
