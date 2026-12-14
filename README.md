# dsh-iui

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/demo-cover.png">
  <img src="docs/demo.gif" width="720" alt="在 DeepSeek Harness 里问几个日常问题，卡片随模型生成逐块出现：咖啡机对比和计算器、可拖动的房贷试算、科目一小测、露营清单和月度开销折线图">
</picture>

录自 DeepSeek Harness 桌面版的标准显示模式，剪掉了等模型回答的时间。卡片逐块出现的过程按原速保留，只有清单后半段是 2 倍速。提问时没有提卡片，出哪种卡片由模型自己决定；咖啡机那一问是追问“能把这三种放一起比一比吗”之后才出的卡片。拖动、选择、勾选和悬停都是在卡片上实际操作的。系统开启“减少动态效果”时，这里显示静态截图。

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的智能界面（Intelligent UI）插件。模型回答时，可以额外给出结构化的内容块（content block），插件把它们渲染成回复下方的交互卡片。每个内容块具体用哪种组件展示，由规则决定；配置了 [TypeSafe Jev](https://typesafe.ai) 后改由 Jev 决定。

这是一个纯插件，不修改 DSH 源码。

## 工作方式

1. **模型给出语义内容。** 模型调用 `render_ui`，给出 summary、comparison、calculator、calendar 等内容块，只描述内容，不描述布局。字段说明由 `ui_reference` 工具按需提供，所以系统提示只有几句话，而且只在当前 agent 能调用 `render_ui` 时出现。
2. **宿主校验。** 插件按字段 schema 和跨字段规则校验每个内容块，例如对比项要覆盖全部属性、公式只能引用输入项、日期必须是真实存在的日期；整张卡片最多 10 个内容块，序列化成 JSON 后最多 32768 个字符，对象和数组最多嵌套 32 层。不通过时，带路径的错误信息返回给模型，由模型修正后重试。
3. **决定组件。** 每个内容块都有若干候选组件，例如 chart 可以是 bar、line、area 或 scatter。配置了 Jev 时由 Jev 选择；Jev 不可用或置信度不足时，由规则选择。
4. **在沙箱中渲染。** 宿主先在 Node 里用同一套组件把每个内容块渲染一遍；某个块渲染出错时，其余块照常显示，出错的块显示一行错误，工具结果会告诉模型是哪个块、为什么。卡片在 `sandbox="allow-scripts"` 的 iframe 中用 React 19 和 [Astryx](https://github.com/meta/astryx) 渲染，iframe 的 CSP 禁止一切网络请求，脚本只允许运行哈希匹配的渲染器本身，内联事件处理器不会执行。点击链接时由外层页面在新标签页打开，只允许 http/https 地址。卡片上的交互状态（选项、输入值、勾选、日期）按会话保存在浏览器本地。
5. **边写边显示。** 卡片是对话里单独的一项，在工作步骤之外，折叠工作步骤后仍然可见。模型还在写 `render_ui` 参数时，卡片先显示标题，每写完一个内容块就显示一块，组件先按规则选。已经写出的参数，包括没写完的内容块和卡片不显示的字段，都按第 2 条的口径计算字符数（解析后再序列化成 JSON 的长度）、内容块数和嵌套层数，超过整卡上限时卡片不再显示。工具返回后只显示校验过的最终卡片。一条回复里有几次 `render_ui`，卡片就按调用顺序排列，过程中不换位。重新打开会话时，卡片从记录里的工具调用和结果重建。工具报错时不显示卡片，错误留在工具那一行。

## 内容块

共 25 类内容块、57 个组件变体：

| 内容块 | 候选组件 |
|---|---|
| summary | callout、card |
| notice | banner、inline |
| comparison | table、card-grid |
| choice | segmented、option-cards、radio-list |
| calculator | sliders、number-fields |
| steps | stepper、numbered-list、accordion |
| metrics | stat-cards、metadata、progress |
| checklist | checkbox-list、cards |
| faq | accordion、list |
| sections | tabs、radio-list、accordion |
| chart | bar、line、area、scatter |
| code | code-block、numbered |
| quote | blockquote、card |
| tags | tokens、badges |
| text | markdown、compact |
| timeline | vertical-steps、dated-list |
| tree | tree、nested-list |
| gallery | carousel、grid |
| glossary | metadata、infotips、list |
| shortcuts | table、list |
| sources | citations、links |
| status | dots、badges |
| timer | countdown、stopwatch |
| people | list、cards |
| calendar | calendar、agenda |

## 内容块示例

每节一类内容块：什么时候用它，以及模型显示它的 `render_ui` 调用。本节由 `pnpm run showcase` 按 `src/prompt.ts` 里的示例重新生成。

<!-- showcase:start -->

### summary

卡片开头的一句结论，配几条支撑要点。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "summary",
      "text": "Two 20-minute sessions suit a schedule with few but longer free slots.",
      "highlights": [
        "Same 40 minutes per week",
        "Fewer context switches"
      ]
    }
  ]
}
```

</details>

### notice

读者不能漏看的风险、注意事项或已验证的结果。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "notice",
      "tone": "warning",
      "text": "These estimates assume every session starts on time."
    }
  ]
}
```

</details>

### comparison

在同一组属性上比较几个选项，比如套餐、方案或型号。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "comparison",
      "title": "Weekly plans",
      "attributes": [
        {
          "key": "sessions",
          "label": "Sessions"
        },
        {
          "key": "length",
          "label": "Each session",
          "unit": "min"
        }
      ],
      "items": [
        {
          "name": "Short",
          "values": {
            "sessions": 4,
            "length": 10
          }
        },
        {
          "name": "Long",
          "values": {
            "sessions": 2,
            "length": 20
          }
        }
      ]
    }
  ]
}
```

</details>

### choice

在几个互斥的选项里挑一个，每个选项附带解释；设置正确答案后就是一道测验。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "choice",
      "prompt": "Which index level holds logical block 261?",
      "correct": "single",
      "options": [
        {
          "id": "direct",
          "label": "Direct",
          "detail": "Direct entries cover blocks 0 to 4 only."
        },
        {
          "id": "single",
          "label": "Single indirect",
          "detail": "Correct: 5 + 256 = 261 starts the second single-indirect block."
        }
      ]
    }
  ]
}
```

</details>

### calculator

用户给了数字，读者想调整输入并实时看到结果。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "calculator",
      "inputs": [
        {
          "key": "total",
          "label": "Weekly total",
          "min": 60,
          "max": 180,
          "step": 10,
          "value": 120,
          "unit": "min"
        },
        {
          "key": "sessions",
          "label": "Sessions",
          "kind": "options",
          "value": 2,
          "options": [
            {
              "label": "Two",
              "value": 2
            },
            {
              "label": "Three",
              "value": 3
            }
          ]
        }
      ],
      "outputs": [
        {
          "label": "Each session",
          "formula": "total / sessions",
          "unit": "min",
          "decimals": 1
        }
      ]
    }
  ]
}
```

</details>

### steps

有先后顺序的操作步骤。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "steps",
      "steps": [
        {
          "title": "Read the inode",
          "detail": "Find iaddr[5] = 90."
        },
        {
          "title": "Read block 90",
          "detail": "Its first entry points to 58."
        }
      ]
    }
  ]
}
```

</details>

### metrics

读者一眼就要看到的几个关键数字或进度。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "metrics",
      "metrics": [
        {
          "label": "Weekly total",
          "value": 120,
          "unit": "min"
        },
        {
          "label": "Completed",
          "value": 80,
          "max": 120,
          "unit": "min"
        }
      ]
    }
  ]
}
```

</details>

### checklist

读者要逐项完成或核对的事项，勾选只留在卡片里。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "checklist",
      "items": [
        {
          "id": "units",
          "label": "Check units"
        },
        {
          "id": "total",
          "label": "Recompute the total",
          "detail": "Multiply sessions by length."
        }
      ]
    }
  ]
}
```

</details>

### faq

读者接下来可能会问的问题和各自独立的回答。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "faq",
      "items": [
        {
          "question": "Can I mix both plans?",
          "answer": "Yes, as long as the weekly total stays at 120 minutes."
        }
      ]
    }
  ]
}
```

</details>

### sections

同一主题的几种讲法，比如简版和详版，读者一次看一种。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "sections",
      "sections": [
        {
          "id": "short",
          "label": "Short",
          "text": "Two sessions of 60 minutes."
        },
        {
          "id": "detail",
          "label": "Detailed",
          "text": "Each session warms up for 10 minutes, then practises for 50."
        }
      ]
    }
  ]
}
```

</details>

### chart

对话里或可靠来源中的一组数字，用来看趋势或对比。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "chart",
      "title": "Minutes per session",
      "x": {
        "key": "total",
        "label": "Weekly total"
      },
      "unit": "min",
      "series": [
        {
          "key": "two",
          "label": "Two sessions"
        },
        {
          "key": "three",
          "label": "Three sessions"
        }
      ],
      "data": [
        {
          "total": 60,
          "two": 30,
          "three": 20
        },
        {
          "total": 120,
          "two": 60,
          "three": 40
        },
        {
          "total": 180,
          "two": 90,
          "three": 60
        }
      ]
    }
  ]
}
```

</details>

### code

读者要复制或研究的代码。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "code",
      "language": "python",
      "code": "per_session = total / sessions"
    }
  ]
}
```

</details>

### quote

带出处的原话引用。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "quote",
      "text": "Premature optimization is the root of all evil.",
      "source": "Donald Knuth"
    }
  ]
}
```

</details>

### tags

分类、属性或状态标签。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "tags",
      "tags": [
        {
          "label": "Scheduling"
        },
        {
          "label": "Feasible",
          "tone": "success"
        }
      ]
    }
  ]
}
```

</details>

### text

放在交互块旁边、卡片里需要的一段说明。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "text",
      "markdown": "Split the week by **free slots**, not by habit:\n\n- Short gaps suit three sessions\n- Long gaps suit two"
    }
  ]
}
```

</details>

### timeline

按时间先后排列的事件或计划。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "timeline",
      "events": [
        {
          "date": "Week 1",
          "title": "Fundamentals",
          "detail": "3 hours"
        },
        {
          "date": "Week 2",
          "title": "Case practice",
          "detail": "3 hours"
        }
      ]
    }
  ]
}
```

</details>

### tree

大纲、组织结构或目录这样的层级。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "tree",
      "nodes": [
        {
          "label": "Case analysis",
          "children": [
            {
              "label": "Quality attributes",
              "detail": "Performance, availability"
            },
            {
              "label": "Architecture styles"
            }
          ]
        }
      ]
    }
  ]
}
```

</details>

### gallery

几个同类的并列示例或案例，每个都能单独看懂。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "gallery",
      "items": [
        {
          "title": "Layered",
          "text": "Separates presentation, logic, and data.",
          "tag": "Style"
        },
        {
          "title": "Event-driven",
          "text": "Components react to published events.",
          "tag": "Style"
        }
      ]
    }
  ]
}
```

</details>

### glossary

读者可能不认识的术语和定义。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "glossary",
      "terms": [
        {
          "term": "Inode",
          "definition": "The record that stores a file's block addresses."
        },
        {
          "term": "Indirect block",
          "definition": "A block that stores further block addresses."
        }
      ]
    }
  ]
}
```

</details>

### shortcuts

键盘快捷键和它们的作用。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "shortcuts",
      "shortcuts": [
        {
          "keys": "Ctrl+Shift+P",
          "action": "Open the command palette"
        },
        {
          "keys": "Ctrl+P",
          "action": "Go to a file"
        }
      ]
    }
  ]
}
```

</details>

### sources

回答用到的来源，点击后在浏览器新标签页打开。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "sources",
      "sources": [
        {
          "title": "RFC 9110: HTTP Semantics",
          "url": "https://www.rfc-editor.org/rfc/rfc9110",
          "note": "Status code meanings"
        }
      ]
    }
  ]
}
```

</details>

### status

多项检查、服务或任务各自的状态。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "status",
      "items": [
        {
          "label": "Weekly total",
          "state": "ok"
        },
        {
          "label": "Essay practice",
          "state": "warning",
          "note": "Only one full essay before the exam"
        }
      ]
    }
  ]
}
```

</details>

### timer

读者限时练习时用的倒计时或计时器。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "timer",
      "label": "Case question",
      "minutes": 45
    }
  ]
}
```

</details>

### people

涉及的人和各自的角色。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "people",
      "people": [
        {
          "name": "Alex Chen",
          "role": "Architect",
          "note": "Owns the design review"
        },
        {
          "name": "Sam Li",
          "role": "Tester"
        }
      ]
    }
  ]
}
```

</details>

### calendar

落在具体日期上的计划或日程。

<details><summary>render_ui 调用示例</summary>

```json
{
  "blocks": [
    {
      "type": "calendar",
      "events": [
        {
          "date": "2026-11-09",
          "title": "Fundamentals review"
        },
        {
          "date": "2026-11-12",
          "title": "Full case practice",
          "detail": "90 minutes"
        }
      ]
    }
  ]
}
```

</details>

<!-- showcase:end -->

## 安装

需要 Node.js 24.9 或更高版本，以及 DSH 0.2.2 或更高版本。

```sh
dsh plugin --profile <profile> add @zengwenliang416/dsh-iui
dsh <profile>
```

插件的 `cordis.patch.yml` 会在 profile 根部插入 `dsh-iui`，`render_ui` 和 `ui_reference` 随之进入全局工具层。

## 配置

不配置也可以使用，此时由规则决定组件。启用 Jev 时，先设置环境变量 `TYPESAFE_API_KEY`，再按需在 profile 的 `cordis.yml` 中调整以下参数：

```yaml
dsh-iui:
  jev:
    enabled: true            # 设为 false 时始终使用规则
    endpoint: https://api.typesafe.ai/v1/systemone
    model: jev-latest
    apiKeyEnv: TYPESAFE_API_KEY
    timeoutMs: 4000
    minConfidence: 0.5       # Jev 置信度低于该值时改用规则
```

启用 Jev 后，卡片的标题和内容块会发送给 TypeSafe 用于决策。不希望内容离开本机时，把 `enabled` 设为 `false`。

## 开发

```sh
pnpm install && pnpm --dir island install
pnpm run build       # 构建沙箱渲染器并嵌入，然后构建插件
pnpm run typecheck
pnpm run test
pnpm run gallery /tmp/iui-gallery light 680   # 按 680px 栏宽渲染全部组件变体（首次运行前先执行 npx playwright install chromium）
```

本地调试时，用 `dsh plugin --profile <profile> add <本仓库路径>` 链接插件；修改并重新构建后，刷新页面即可生效。

gallery 输出整页一张图和每个变体各一张图，并列出伸出卡片、被裁掉、被省略号截断的文字和横向滚动的元素；第四个参数写 `long` 时，每段显示文字都加一段长尾巴，用来检查窄栏里的折行。gallery 和 `scripts/render-cards.mjs` 都经生产环境的卡片 iframe（`src/client/CardFrame.tsx`，同样的 CSP 和高度上限）渲染，每个变体或每张卡片各占一个 iframe。`scripts/render-cards.mjs` 从会话记录中取出卡片并截图。`scripts/demo.mjs` 对一个运行中的 DSH 服务录制端到端演示。

## 许可

MIT。沙箱渲染器打包了第三方代码，其许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
