# ATE 复习台 · 工程实现规范 v1.0

本文件是**实现契约**。视觉口径看 `DESIGN.md`，token 看 `src/styles/tokens.css`，数据字段看 `README.md`（项目根）。
任何员工开写之前三份都读一遍；改接口先改本文件。

## 0 技术栈与硬约束

- Vite 8 + React 19 + TypeScript 7（`tsc -b` 严格模式：`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`、`erasableSyntaxOnly` 全开，别用 enum / 参数属性）。
- Tailwind CSS v4 已接（`src/index.css` 里 `@import 'tailwindcss'`），但**视觉值一律走 `var(--token)`**，不写裸色值。
- `react-router-dom` v7 已装，用 **HashRouter**（GitHub Pages 子路径下最稳）。
- `ts-fsrs` v5 已装，用于间隔重复。
- `marked` 已装，用于渲染 markdown（`sections` / `rawMarkdown` / 蒸馏小节）。渲染后必须过滤危险的 `javascript:` 链接与内联 `<script>`；不要引入 `dangerouslySetInnerHTML` 之外的额外依赖。
- 纯静态：`vite.config.ts` 已设 `base: '/ate-review/'`。**所有运行时资源（JSON、图片）用 `import.meta.env.BASE_URL` 拼路径**，不要写死 `/`。
- 首屏 JS 不允许包含 `stations.json`(0.59MB) / `distillations.json`(2.6MB) / `searchIndex.json`(6.9MB) 的正文。全部走 `fetch(public/data/...)` 懒加载。
- 不使用任何外部 CDN（字体、图标、库）；图标自己画 inline SVG，线宽 1.5。

## 1 数据流水线 `scripts/prep-data.mjs`

`npm run prepare-data` 读 `src/data/*.json`，输出到 `public/data/`（可重复执行、幂等）：

| 输出 | 内容 |
|---|---|
| `public/data/meta.json` | `{generatedAt, counts:{stations,quizzes,chunks,distills,testItems,codeSnippets,conflicts}, conflictSummary}` |
| `public/data/crossIndex.json` | 原样拷贝（47KB） |
| `public/data/stations-index.json` | 29 条轻量摘要：`{id, order, title, station, stage, prerequisites, dimensions, dimensionLabels, tags, status, headline, keyPointCount, quizCount, charCount, relatedDistillIds, testItemIds, codeSnippetIds}` |
| `public/data/stations/S01.json` … `S30.json` | 单站完整对象（含 `plain/analogy/keyPoints/pitfalls/sections/quiz/rawMarkdown`） |
| `public/data/testItems.json` | `{items:[...]}` 原样 |
| `public/data/codeSnippets.json` | `{items:[...]}` 原样 |
| `public/data/conflicts.json` | `{meta, conflicts:[...]}` 原样 |
| `public/data/distill-index.json` | `{id,title,date,time,topics,headline,keyPointCount,relatedStationOrders,dimensions,charCount}` |
| `public/data/distill/D01.json` … | 单篇完整对象 |
| `public/data/functions.json` | 测试机函数速查：从 `codeSnippets.json` 的 C/C++ 代码里正则抽取出现的机台 API 与函数（如 `StsGetParam`、`StsSetParam`、`delay_ms`、`VIN.Set`、`cbit.SetOn`、`StsGetPinName`…），每条 `{name, kind:'api'|'method'|'util', signature?, occurrences, snippetIds, stationOrders, snippetTitles}`，按 `name` 去重合并。只抽真实出现的名字，不要编造。 |
| `public/data/search/manifest.json` | `{chunks, shards:[{file, from, to, count, keywords:[…], stages:[…], sources:{station:0,distill:0,…}}]}` |
| `public/data/search/shard-00.json` … | 每片 ≤ 320 个检索块（约 500KB），文件内 `{from,to,chunks:[…]}` |

分片规则：块按 `searchIndex.chunks` 原顺序切；`manifest.shards[].keywords` 取该片内出现频次最高的 120 个 `keywords` 词条（去重），用于粗筛。

同时生成 `public/data/quiz-bank.json`：41 道题扁平表 `{id:"S01:0", stationOrder, stationTitle, stage, dim, q, a, plain}`（供自测页与错题本不必加载整站）。

## 2 类型 `src/types.ts`

按真实数据字段写 interface（只放前端用到的）：`Stage`, `Dimension`, `StationSummary`, `Station`, `KeyPoint`, `QuizItem`, `TestItem`, `CodeSnippet`, `Conflict`, `DistillSummary`, `Distill`, `CrossIndex`, `FunctionRef`, `SearchChunk`。
字段名与 JSON 完全一致，不要重命名。可空字段标 `?:`。

## 3 数据层 `src/lib/data.ts`

```ts
const base = import.meta.env.BASE_URL // '/ate-review/'
async function getJson<T>(rel: string): Promise<T>   // 带内存缓存 + 失败抛 DataError
export const loadMeta, loadCrossIndex, loadStationsIndex, loadStation(order: number),
  loadTestItems, loadCodeSnippets, loadConflicts, loadDistillIndex, loadDistill(id),
  loadFunctions, loadQuizBank
```
- 所有 `load*` 返回 `Promise`，结果缓存在 `Map`。
- 额外提供同步选择器：`stationsByStage(index)`, `stationByOrder(order)`, `dimensionStations(crossIndex, key)`, `searchStations(list, q)`（标题/标签/headline 模糊）。
- 失败时不要白屏：抛 `DataEmptyError`，页面显示"数据没加载出来，点这里重试"的空状态。

## 4 进度与 FSRS

### 4.1 存储 `src/lib/storage.ts`

localStorage 两个键，全部带版本号：

```ts
// 'ate-review:progress:v1'
type Progress = {
  version: 1
  stations: Record<string, { state: 'new' | 'learning' | 'mastered', lastViewedAt?: string, updatedAt: string }>
  cards: Record<string, FsrsCardRecord>          // key: 'st:S01' | 'q:S01:0'
  quiz: Record<string, { attempts: { at: string, correct: boolean }[], lastCorrect?: boolean, wrongCount: number }>
  marks: Record<string, { at: string, quote: string, note?: string }[]>  // key: 'S01:concepts' 等
  events: { at: string, type: 'view'|'quiz'|'rate'|'mark'|'import', ref: string }[]  // 最多 500 条
}
// 'ate-review:ai:v1'
type AiSettings = { preset: 'openai'|'deepseek'|'anthropic'|'custom', baseUrl: string, model: string, apiKey: string, temperature: number }
```
- 读写用 `loadProgress() / saveProgress(patch)`，`saveProgress` 合并写入并触发 `window` 自定义事件 `ate-progress-change`，所有组件用 `useProgress()` hook 订阅（同一标签页内也立即刷新）。
- 首次访问给空结构；`JSON.parse` 失败时回落到空并保留一份备份键 `ate-review:progress:corrupt`。
- 导出：`exportProgress()` 返回 `Blob`（`ate-review-progress-YYYYMMDD.json`，含 version/progress 与导出时间）；导入：`importProgress(file)` 校验 `version` 与结构，失败给出中文错误。
- API Key 只存 `ate-review:ai:v1`，**绝不出现在导出文件里**。

### 4.2 FSRS `src/lib/fsrs.ts`

用 `ts-fsrs` v5（`fsrs`, `createEmptyCard`, `Rating`, `State`, `generatorParameters`）：

- 站点卡 `st:<id>`：进入站点详情并停留 ≥ 5 秒，或点"标记已掌握"时创建 / 更新。评分映射：看完未自测=`Good`，自测全对=`Easy`，自测错 ≥ 1=`Hard`，答完仍说不清=`Again`。
- 题目卡 `q:<station>:<index>`：答错 `Again`，答对首次 `Good`，答对且历史错过的 `Hard`→ 由实现决定但必须只有四个 `Rating`。
- 对外 API：
```ts
getDueCards(now): { key: string, type: 'station'|'quiz', ref: string, due: string }[]
getTodayPlan(limit = 6): PlanItem[]        // 到期卡优先，其次"薄弱维度"里未掌握的站，最后新站
rateCard(key, rating): void                // 写回 storage
weakDimensions(): { key: DimensionKey, label: string, score: number, stationOrders: number[] }[]
nextStation(): StationSummary | null
```
- 薄弱度算法（写死并注释）：每站得分 = 自测正确率(0–1)*0.5 + 掌握状态(0/0.5/1)*0.3 + 复习新鲜度(0–1)*0.2；四个维度取所属站均值升序。
- FSRS 参数用 `generatorParameters({ enable_fuzz: true })` 默认即可。

### 4.3 Hook

`src/lib/useProgress.ts`：返回 `{ progress, setStationState, recordQuiz, addMark, removeMark, rate, refresh, importData, exportData }`，全部即时持久化。

## 5 RAG 与 AI 助教

### 5.1 检索 `src/lib/rag.ts`

1. `tokenize(q)`：英文数字按词、中文按 **2 字滑窗** 切（与 `searchIndex.keywords` 生成口径一致），去停用词表（`的 了 是 在 和 与 及 怎么 为什么 什么 如何 请问` 等）。
2. 粗筛：拉 `manifest.json`（约十几 KB），按 `shards[].keywords` 与 token 交集打分，取前 3 片 `fetch`（缓存到 sessionStorage 的 `ate-rag-shard-*`，每片只取一次）。
3. 精排：块得分 = Σ(命中 token 数 × 1) + 标题命中 ×2 + `priority` 越低越优先（`score -= priority*0.15`）；同 `sourceId` 只保留最高分 2 块避免刷屏。
4. 返回 Top 5 `{id, title, heading, text, sourceType, sourceId, stageCode, score}`；`sourceType` 映射中文来源（station→站点笔记 / distill→课堂精讲 / kb→知识库 / conflict→待确认 / testitem→测试项 / code→代码）。
5. 用户当前上下文（当前站 order / 当前测试项 id / 当前代码 id）作为**加权提示**：同 `sourceId` 的块 +3 分，不作为唯一来源。
6. 全程不阻塞 UI：检索中显示"正在翻资料…"。

### 5.2 Provider `src/lib/ai.ts`

- `presets`：`openai → https://api.openai.com/v1, gpt-4o-mini`；`deepseek → https://api.deepseek.com/v1, deepseek-chat`；`anthropic → https://api.anthropic.com/v1, claude-sonnet-4-5`；`custom` 空。
- `chatStream({messages, settings, onDelta, signal})`：
  - OpenAI 兼容：`POST {baseUrl}/chat/completions`，`stream:true`，SSE 解析 `data:` 行，取 `choices[0].delta.content`；非流式回落 `choices[0].message.content`。
  - Anthropic：`POST {baseUrl}/messages`，头 `x-api-key`、`anthropic-version: 2023-06-01`、`anthropic-dangerous-direct-browser-access: true`，解析 `content_block_delta.delta.text`。
  - 错误统一转中文：401→"API Key 不对或没权限"，429→"额度/频率超限"，CORS/网络→"浏览器直连被拦（中转域名需允许跨域）"，其它带 status 原文。
- 未配置 Key：输入框仍可用，发消息时提示"先去设置里填 API Base 与 Key"，并给"打开设置"按钮。
- `buildPrompt(question, contexts, currentRef)`：中文 system prompt——"你是顶策 ATE 培训助教，只依据【资料】回答；每条结论后用 [1][2] 标出处；资料不足就说资料没写、建议问老师或上机确认；不要编造电压/时序数值。" + 资料块（每块带 `[n] 来源 · 标题 › 小标题`）。

### 5.3 UI

- 全局右下角悬浮按钮（钢蓝 44px 圆形，内联 SVG 对话图标）+ 快捷键 `⌘/Ctrl + K` 打开右侧抽屉 420px（≤640px 时全屏）。
- 抽屉结构：标题栏（"AI 助教" + 当前上下文 chips + 清空 + 关闭）→ 消息流（用户右、助手左，助手消息下方列引用 chips，点击可跳对应站/精讲）→ 输入框（多行，Enter 发送 / Shift+Enter 换行）+ 停止按钮。
- 站点/测试项/代码页有"就这一页提问"按钮，带入上下文（标题 + 头 1200 字正文）。
- 设置页有 AI 卡：预设下拉、Base URL、模型、Key（密码框 + 显示/隐藏）、温度、连通性测试按钮（发一句 "ping"，显示延迟与返回片段）、清除 Key。
- 首屏不加载任何检索分片。

## 6 页面与路由（HashRouter）

| 路由 | 页面 | 必须包含 |
|---|---|---|
| `/` | 首页 | hero（`hero-ate-wafer.png`）+ 一句话 + 两个动作；"今天复习"（FSRS 今日计划 ≤4 条）；7 阶段主线（纸感叠卡，可点）；四大维度入口；薄弱模块 2–3 条；进度条；最近学习 |
| `/stage/:code` | 阶段页 | 阶段目标、该阶段站点列表（卡）、前置阶段提示、上一个/下一个阶段 |
| `/station/:order` | 站点详情 | 面包屑；标题 + 状态 + 维度标签；`plain.headline` 大字号 + `plain.body`；`analogy` 独立引文块；"为什么/怎么用"要点列表按 `keyPoints[].dim`；（按内容出现）交互图解：S01/S11/S13 出现 Kelvin、S17/S20 出现开漏、S18/S21 出现 I²C/单总线、S07/S08/S09/S13 出现 LDO 压差；自测题（答题→判分→解析→写 FSRS）；关联测试项/代码/精讲/待确认；"展开原文"折叠 `sections`（core/concepts/engineering/pitfalls/sources，markdown）；标记重点；上一站/下一站 |
| `/dim/:key` | 维度视角 | 顶部四维胶囊切换（machine/chip/test/caution）；该维度站点 + 相关精讲 + 相关测试项 + 相关代码；一键"只看未掌握" |
| `/test-items` | 测试项 | 16 个测试项卡：**最前面大白话"为什么测 + 失效模式"**，然后怎么测/判据/踩坑；关联站跳转 |
| `/code` | 代码精读 | 左侧代码清单（按站分组），右侧代码块（行号、复制、折叠长行）+ 大白话注释；顶部搜索 |
| `/functions` | 函数速查 | `functions.json` 字母索引表：名字 / 类型 / 出现次数 / 所在代码 / 关联站；点开看签名与所在片段 |
| `/distill` | 课堂精讲 | 25 篇列表（日期/主题/时长/关联站），点开 `/distill/:id`：导读、关键点、带时间戳小节、代码片段、全文折叠 |
| `/conflicts` | 冲突与待确认 | 顶部统计（共识 2 / 上机 6 / 问老师 15）；筛选；每张卡：问题 → 双方判断与依据 → 最终裁决 → 怎么确认；P0 用 `--accent` 竖线标记；"不盲信单一死判据"提示条 |
| `/review` | 复习 | 今日计划、到期卡、错题本（答错过的题 + 重做）、按维度薄弱排序、导出/导入进度 |
| `/settings` | 设置 | AI 卡（见 6 节）、学习数据卡（导出/导入/清空，清空前二次确认）、关于（数据来源与"资料仅供复习，判据以老师与 datasheet 为准"） |

侧栏（`StageRail`）：7 阶段可展开→站点；底部固定入口：测试项 · 代码精读 · 函数速查 · 课堂精讲 · 冲突与待确认 · 复习。移动端折叠为顶部汉堡 + 抽屉。

## 7 四张交互图解（SVG，独立组件，纯手写路径）

全部：`viewBox` 自适应宽度、`role="img"` + `aria-label`、主色高亮、数值用等宽字体、无第三方库、无外部图片。

1. `KelvinDiagram`：切换「二线制 / 四线制」。画 DUT + 电流源 + 电压表 + 两根/四根引线。二线制：显示 `V_meas = V_DUT + I·(2R_wire)`，可拖 `I`(1mA–1A 对数) 与 `R_wire`(10mΩ–2Ω)；四线制：误差归零，标注 Sense 不走电流。输出：真实 V_DUT、实测值、误差 %（>0.1% 标 `--danger`）。
2. `OpenDrainDiagram`：三态「悬空无上拉 / 强上拉 1kΩ / 弱上拉 100kΩ」。画 NMOS 开漏 + 上拉电阻 + 负载电容，右侧画上升沿波形（RC 充电曲线，`τ=RC`）。悬空：高电平拉不起（浮空电压≈0，标"逻辑失效"）；1kΩ：边沿 ~µs 级、低电平被抬高（标注 `V_OL` 风险）；100kΩ：边沿慢成"鲨鱼鳍"（标 I²C 400kHz 不适用）。显示 τ 数值与"能否跑 100k/400kHz"结论。
3. `I2CDiagram`：时序图。可点 `Start / Addr / ACK / Write 0 / Write 1 / Read Gap` 六个段，点击高亮该段并显示 SCL/SDA 电平、采样窗口（SCL 高电平中点）、注释；同时右侧显示"当前段含义"大白话。允许播放整段（可选，不强求）。
4. `LdoDropoutDiagram`：拖 `Vin`(2.5–6V) 与 `I_load`(0–300mA)。画 LDO 框图 + 传输管，右侧 Vin-Vout 曲线：`Vout = min(Vin - I·R_drop, V_set)`；进入 dropout 区时高亮并标"掉出稳压区，纹波/负载调整率恶化"。数值实时显示。

图解嵌在站点页对应位置（按上面映射），也可从"专题"入口单独打开（`/station/:order#diagram`）。

## 8 文案与空状态

- 全部中文、口语、具体。禁止 `Lorem`/`示例文字`/`TODO`/`href="#"`/空 `onClick`。
- 空状态必须写实话：例如错题本为空 → "还没有错题。答错一道，这里就会替你记下来。"；未填 Key → "还没接模型。填上你自己的 API，问题只在你浏览器里发出去。"
- 页脚一句话：`资料来自顶策 50 期集训笔记与课堂精讲，判据以老师与 datasheet 为准。`

## 9 验收（必须自测并贴输出）

```bash
npm run prepare-data && npm run build      # 0 error
npx tsc -b --noEmit                        # 0 error
grep -rnE 'href="#"|TODO|FIXME' src/ || true
grep -rnE '#[0-9a-fA-F]{3,8}\b|rgba?\(' src/ --include=*.tsx | grep -v tokens.css || true
```
- 首屏 `dist/assets/*.js` 主 chunk gzip < 260KB，且 `dist` 内不含 `searchIndex.json` / `distillations.json` 原文（它们在 `dist/data/` 里按需加载，允许存在但不得被 import）。
- 移动端 390px 无横向滚动条。
