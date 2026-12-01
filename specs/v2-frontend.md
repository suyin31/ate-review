# v2 前端施工单（codex）

## 现状
- 旧站：`src/App.tsx`（HashRouter，S01–S30 站骨架）、`src/pages/*`、`src/components/*`，数据 `public/data/stations-*.json`。**保留可复用的 lib：`src/lib/{fsrs,storage,ai,rag,data}.ts`**。
- 新数据：`public/data/v2/{blocks.json,index.json,module/<id>.json}`，形态见 `specs/v2-structure.md`。
- 新正文：`content/v2/modules/<id>.md` → 已转成模块 JSON（blocks: takeaway/text/table/list/lab）。

## 目标
新建 `src/v2/`，路由切到 v2；旧站代码保留但不再被路由引用。构建 `dist` 仍是 `/ate-review/` 基路径。

### 路由
| 路由 | 页面 |
|---|---|
| `/` | 首页 |
| `/learn/:blockId` | 块页（三层：芯片层 → 平台分支 → 模块） |
| `/modules/:moduleId` | 模块页 |
| `/tests` `/tests/:id` | 测试项 |
| `/code` `/code/:id` | 代码与函数 |
| `/conflicts` | 冲突与原厂定论 |
| `/terms` | 术语速查 |
| `/review` | 复习（FSRS） |
| `/tutor` | AI 助教 |
| `*` | 404 |

禁止 `station`、`第N站` 出现在任何字符串里。

### 首页（自上而下）
1. 顶栏：字标「ATE 复习台」+ 搜索框（输入即查：模块标题/问题、测试项、代码片段、术语；显示下拉结果，回车进第一条）。
2. 两卡并排（手机上下）：「接着刷」= 上次打开的模块 + 该模块 question + 继续按钮；「今日到期 N 张」= FSRS 到期数 + 开始复习。
3. 五个块：块 1/5 为普通宽卡；块 2/3/4 为芯片卡，卡面显示芯片名、一句话原理、`平台 · 模块数`（如 `T861 · 4 节  8200 · 7 节`）、掌握度细进度条。点击进 `/learn/:blockId`。
4. 页脚：数据来源 + 「判据以老师与 datasheet 为准」。

### 块页
- 芯片层模块先列（`layer==='chip'`），然后按 `platform` 分组渲染平台分支（T861 / STS8200 / S100 / MS8000），每组一个标题 + 模块卡列表。
- 模块卡：序号（块内显示号，如 `2B.6`，从 registry 顺序算）、标题、question（1 行截断）、预计分钟、状态点（verified/pending）。
- 顶部有块名 + 一句话说明 + 返回。

### 模块页
- 面包屑：块 › 平台 › 模块标题。
- 首块 takeaway 用大字（18–20px）独立卡片，左侧一条 3px 钢蓝竖线。
- `text`：正文 15–16px，行高 1.75，**最多 3 行**（数据已保证），段间距 12px。
- `table`：全宽，表头 12px 灰、行高 40px、首列等宽；手机上容器横向滚动且首列 sticky。
- `list`：无序用短横点，有序用数字；每项 ≤1 行，项距 8px。
- 行内 `` `...` `` 渲染成等宽胶囊：`bg: var(--bg-alt)`、`border: 1px var(--line)`、`radius: 4px`、`font: 12.5px ui-monospace`、`padding: 1px 5px`。
- `lab`：内嵌卡片（见下），标题「动手试试」。
- 底部：上一个/下一个模块 + 「标记为已复习」（写 storage，影响掌握度）+ 「去复习这一节」（FSRS scope = moduleId）。
- 折叠：所有 `## 小节` 默认展开但整页只显示 takeaway + 第一小节，其余用小节标题折叠（`<details>` 风格，默认收起），避免一屏塞满。

### 交互电路（lab 组件）
- 统一容器：暖白纸底卡 + 标题 + 画布（SVG 或 canvas）+ 控件区 + 波形条。
- 必须实现：电流粒子（沿路径循环运动，速度 ∝ 电流）、节点电压气泡、实时波形条（canvas 折线，随参数重画）、控件（分段按钮/滑块，触控区 ≥44px）。
- 7 个 labId：`lab-open-drain` `lab-kelvin` `lab-ldo-dropout` `lab-i2c` `lab-1wire` `lab-vi-quadrant` `lab-cbit`。参数与联动规则见 `work/ate-v2-structure/proposal-agy.md` 第 9.3 节（先读它）。
- 本轮先做 4 个：`lab-open-drain` `lab-kelvin` `lab-ldo-dropout` `lab-1wire`；其余 3 个先用占位卡（标题 + 一句说明 + 「施工中」），不许崩。

### 排版硬约束（会抽查）
- 任何连续正文 ≤3 行；不许出现 `text` 块超过 3 行的渲染（数据侧已校验，渲染层再截断保险）。
- 数值/引脚/API 一律胶囊；表格列 ≤5。
- 手机 390×844 首屏不出现横向滚动；桌面 1440 最大内容宽 1120。

### 复用
- FSRS：按 moduleId 建卡；`/review` 拉所有到期模块卡。
- RAG/AI 助教：沿用 `src/lib/rag.ts` 与 `ai.ts`，索引换到 v2 分片（`public/data/v2/search/*`，由数据管线生成；本轮可先复用旧 `public/data/search/*`）。
- 样式：沿用 `src/styles/tokens.css` 的变量，不写裸色值。

### 验收
`npm run build` 必须过（tsc 严格模式）；`npm run dev` 打开 `/`、`/learn/b2`、`/modules/b2-8200-uvlo`、`/review` 不报错。
