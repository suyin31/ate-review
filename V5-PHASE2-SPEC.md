# ATE 复习站 v5 · 第二阶段施工规范（复习中心 / 错题本 / 存储统一）

本文件是 Phase 2 的唯一施工依据。所有代码由 `codex-vps exec -m gpt-6.3-astra` 实现，实现时严格按本文件；与旧文件冲突时以本文件为准。

## 0. 边界（不可越线）

- 只改 `/workspace/work/ate-v5-proto`。**禁止**改 `/workspace/projects/ate-review-v4`，**禁止** `git push`，**禁止**改远程分支。
- 不新增任何 npm 依赖；不引入外部字体 / 图标 CDN；不请求任何第三方脚本。
- 不改 `src/data/**` 下的内容数据（章、题、图、术语一律只读）。
- 不写 `any` 滥用；`npx tsc -b` 必须零报错；`npm run build` 与 `VERCEL=1 npm run build` 必须通过。
- 视觉只使用 `src/styles/tokens.css` 既有变量（可新增局部变量但值必须取自既有 token 或 rgba 派生），保持 OJO 暖米白 + 工程蓝、浅色/暗色两套都成立。
- 手机 `390×844` 不得出现横向滚动；桌面 `1440×900` 同理；console 零报错。
- 所有界面文案用简体中文，不夹英文句子（技术名词保留原样，如 FSRS、LDO）。

## 1. 存储层统一：`src/lib/studyStore.ts`（新建）

### 1.1 键表（新命名空间 `ate.v5.`）

| 用途 | 键 | 值 |
|---|---|---|
| 章卡（FSRS） | `ate.v5.card.<chapterId>` | ts-fsrs Card JSON（原样） |
| 上次读到 | `ate.v5.last` | chapterId 字符串 |
| 章末自测结果 | `ate.v5.quiz.<chapterId>` | `{date,correct,total,rating}` |
| 术语卡（FSRS） | `ate.v5.f.<chapterId>.<cardId>` | ts-fsrs Card JSON |
| 错题 | `ate.v5.m.<chapterId>.<qid>` | `Mistake`（见 1.4） |
| 迁移标记 | `ate.v5.meta.migration` | `{at:string, copied:number, skipped:number}` |

旧键只读、不再写入：
- `ate.v3.<chapterId>`（章卡）、`ate.v3.last`
- `ate.v4.quiz.<chapterId>`、`ate.v4.f.<chapterId>.<cardId>`

### 1.2 迁移规则（必须无损）

`migrateLegacy()`：模块首次加载时执行一次（同一次运行内用模块级 flag 保证只跑一次；结果写 `ate.v5.meta.migration`，但**每次启动仍要重新扫一遍**，因为老用户可能在别的标签页/旧版里产生新数据；判定条件始终是「目标键不存在才复制」）。

- 逐个枚举 `localStorage` 键，按上表映射旧键 → 新键：
  - `ate.v3.<id>` → `ate.v5.card.<id>`（`<id>` 必须是 59 章之一；`ate.v3.last` 单独处理，值必须是合法 chapterId）
  - `ate.v4.quiz.<id>` → `ate.v5.quiz.<id>`
  - `ate.v4.f.<id>.<cardId>` → `ate.v5.f.<id>.<cardId>`
- **复制而不是搬走**：旧键保留不删，线上 v4 仍可读；已存在的新键绝不被旧值覆盖。
- 复制前按现有 `restore()` 的校验规则校验章卡/术语卡（日期可解析、`state ∈ 0..3`、数值字段有限且 ≥0）；校验失败的键跳过并计入 `skipped`，不得抛异常。quiz 结果校验 `date` 是字符串、`correct/total` 是有限数。
- 任何 `localStorage` 异常（隐私模式、配额）都必须 catch 后静默降级，页面照常可用。
- 对外暴露 `migrationReport(): {at:string, copied:number, skipped:number} | null` 供调试与自检（不挂 `window`）。

### 1.3 章卡 / 术语卡 / 自测 API

把现有 `src/lib/study.ts`、`src/lib/quiz.ts` 的存取实现搬进 `studyStore.ts`，**对外 API 签名保持兼容**，两个旧文件改为薄壳 re-export（页面 import 不改也能跑）：

- 章卡：`getCard`、`loadAll`、`review`、`dueList`、`blockStats`、`lastChapter`、`markLast`、`resumePoint`（语义不变，只是键换成 `ate.v5.*`）。
- 术语卡：`reviewCard`、`dueItemCount`（语义不变）。
- 自测：`readQuizResult`、`commitQuiz`（语义不变）。
- 新增：
  - `dueTermList(): { chapterId:string; cardId:string; due:string }[]` —— 扫描 `ate.v5.f.*`，`due <= now`，按 due 升序；解析失败静默跳过。
  - `chapterCardList(): { chapterId:string; due:string; reps:number }[]` —— 所有 reps>0 的章卡（供复习中心统计与「下一张到期」）。
  - `nextDueAt(): string | null` —— 章卡+术语卡里最近的一个到期时间。

### 1.4 错题 API（同一文件）

```ts
export type Mistake = {
  chapterId: string
  qid: string
  picked: number        // 最近一次选择的选项下标
  at: string            // 最近一次答错时间（ISO）
  wrong: number         // 答错次数
  ok: number            // 答对次数（用于「已掌握」判定）
  mastered: boolean
}
```

- `recordAnswer(chapterId, qid, picked, answer): void`
  - 答错：无记录则新建（wrong=1），有记录则 `wrong+1`、`picked` 更新、`at` 更新、`mastered=false`。
  - 答对：无记录则什么都不做；有记录则 `ok+1`、`picked` 更新、`mastered = true`（答对一次即视为已掌握，可撤销）。
- `listMistakes(): Mistake[]` —— 全部错题，按 `at` 倒序；解析失败跳过。
- `countActiveMistakes(): number` —— `mastered === false` 的条数。
- `setMastered(chapterId, qid, mastered: boolean): void`
- `removeMistake(chapterId, qid): void`

写入后统一 `notifyStudyChange()`（由调用方在组件层调用，避免 store 依赖 DOM 事件；但 store 内部写错题也允许直接 dispatch `ate-study-change`，二者选一，保持一致即可）。

## 2. 路由与导航

新增两个懒加载页面路由：

- `/review` → `src/pages/Review.tsx`（复习中心）
- `/mistakes` → `src/pages/Mistakes.tsx`（错题本）

导航（`src/app/Nav.tsx`）：

- 桌面（>720px）：`全部章节`、`复习`（→`/review`，有到期时在文字后加一个 4px 蓝点，`aria-label` 写「复习，N 张到期」）、`电路实验室`、`术语速查`、`AI 助教`。
- 手机菜单新增两项：`复习中心`、`错题本`（顺序放在「全部章节」之后）。
- 「复习」与「错题本」条目在当前路由时 `aria-current="page"`。

首页（`src/pages/Home.tsx`）接线：

- 「今日复习」卡的主按钮在有到期（章卡或术语卡）时统一指向 `/review`，文案`开始今日复习`；`fresh` 时仍是「从第一课开始」；`complete`/`last` 分支不变。
- 卡片正文两行：`到期术语卡 N 张 · 到期章卡 M 张`；再起一行小字 `错题本 K 题`（K>0 时可点 → `/mistakes`；K=0 显示 `错题本暂无`，不可点）。
- 删掉首页原来「选择章节复习闪卡」的 `<details>` 折叠列表（由复习中心的术语队列取代），`chooseDeck` 状态与相关样式一并删除，避免死代码。
- 首页统计条与 hero 不动。

## 3. 复习中心 `/review`

页面骨架（自上而下）：

1. 页头：eyebrow `复习 · REVIEW`；`h1` **复习中心**；副标题一行 `到期队列一次刷完，模块小测练手，答错自动进错题本`。
2. 分段控件（segmented）：**复习队列** / **模块小测** / **错题本**（第三项是 `<Link to="/mistakes">`，当前路由不在本页时不高亮）。移动端三项等分、不换行。
3. 概览条：三个数字块——`到期章卡`、`到期术语卡`、`未掌握错题`（数字 `num` 等宽），0 时数字变 muted。

### 3.1 复习队列（默认视图，`data-review-queue`）

- 卡「今日队列」：
  - 有到期：`h2` `N 张待复习`；说明 `章卡 A 张 · 术语卡 B 张 · 按到期先后排列`；主按钮 **`开始今日队列`**。
  - 无到期：`h2` `今日已清空`；说明 `下一张章卡 X 后到期`（复用 Home 的时间格式化风格：分钟/小时/天）；下方 `去练一组小测` 次按钮 → 切到小测分段。
  - 从未学过：`h2` `还没有复习记录`；说明 `学完一章的闪卡与自评后会排进这里`；次按钮 `浏览全部章节` → `/chapters`。
- 队列会话（点「开始今日队列」后原地替换队列卡，`data-review-session`）：
  - 顶部：进度 `已清 x / N`（`num`）+ 细进度条（`.bar`）+ 右侧 `结束` 文本按钮。
  - 卡片类型徽标：章卡显示 `章卡 · 2.6`（章号 + 章名，`data-chapter-id`），术语卡显示 `术语卡 · 2.6`。
  - 章卡正面：章名 + `chapter.question`（题干当作回忆提示）；`显示答案` 按钮（或空格）。
  - 章卡背面：从 `loadChapter(id)` 的渲染结果里取 `.conclusion` 的纯文本（取不到时取正文第一段前 120 字）；再列 3 个 `keywords` 小 chip；底部评分三档：**`忘了` / `模糊` / `记得`**（对应 `review(id,'again'|'hard'|'good')`）+ `回到本章`（→`/c/<id>` 新标签不必，同页跳转即可）。
  - 术语卡正/反面与章末闪卡一致：正面术语 + `点一下翻面`，背面释义 + **`认识`**（known=true）/ **`不认识`**（known=false）+ `回到本章`。
  - 评分后自动下一张；`跳过` 把当前卡移到同类队列尾部（不计分，若全部剩余都被跳过则直接进入完成态）。
  - Esc 结束本轮（不弹确认，已评分的不回滚），焦点回到「开始今日队列」按钮。
  - 键盘：`Space`/`Enter` 翻面（仅在未聚焦按钮时由容器处理，输入框内不拦截），`1/2/3` 对应三档评分（术语卡 `1` 不认识、`2` 认识）。
  - 完成态（`data-review-done`）：`h2` `本轮清空`；`清掉章卡 A 张 · 术语卡 B 张 · 跳过 S 张`；`下一张 X 后到期`；按钮 `返回队列`、`去练一组小测`。
  - 无障碍：会话容器 `role="region" aria-label="复习队列"`；进度文本与评分结果用 `aria-live="polite"`；评分按钮高度 ≥44px。

### 3.2 模块小测（分段切换，`data-quiz-setup` / `data-quiz-session`）

- 设置区：
  - 范围 chips（单选）：`全站` + `B1 … B7`，文案用 `pad2(num) + ' ' + block.title` 的短版（长标题截断，`title` 属性给全名）。
  - 模式（单选，两个卡片式 radio）：`练习`（`点选即判，答错进错题本`）/ `限时测 · 5 分钟`（`交卷后统一看解析`）。
  - 规则说明一行：`一次 10 题 · 从所选范围随机抽题`。
  - 主按钮 **`开始小测`**；按钮下方小字 `当前范围共 N 题`（N 为范围内题量，抽到的题量 `min(10, N)`）。
  - 题量、范围统计需在范围切换时更新；题量靠 `import.meta.glob('../data/quiz/*.json')` 计算 `questions.length`，全部章节数据只在点开始/切范围时加载（并发 ≤4，失败可重试）。
- 会话（`data-quiz-session`）：
  - 顶部：`第 x 题 / 共 N 题`（`num`）、范围标签、`练习` 或计时器 `04:58`（`role="timer"`）；细进度条。
  - 题干 + 4 选项（字母 A–D，样式沿用现有 `.quiz-option` 视觉体系，但本页独立类名 `rv-option`，不复用 reader 里带 `chapterId` 的样式耦合）。
  - 练习模式：点选立即判定（正确绿、错误红、正确项描边高亮）+ 解析（`why`）+ `下一题`；答错立即 `recordAnswer`，答对也调用（用于已掌握回写）。
  - 限时模式：点选只记录选择（可改选），不揭示答案；`交卷` 按钮常驻；倒计时归零自动交卷。交卷时统一 `recordAnswer` 全部作答。
  - 结束页（`data-quiz-result`）：得分 `X / N`、用时（限时模式）、评语（复用 `mapScore` 的档位语义：很稳/掌握得不错/有几处要回看/建议重读）；错题清单逐条可展开解析；按钮 `重刷本次错题`（用本场错题组题重开一场练习）、`返回设置`、`查看错题本`（→`/mistakes`）。
  - Esc 退出会话：练习模式直接回设置；限时模式弹一次确认（`role="alertdialog"`，文案 `退出后本场成绩不保留`，按钮 `继续答题` / `退出`），Esc 再按关闭确认框。

### 3.3 与首页打通

- 首页「开始今日复习」→ `/review`，落到复习队列分段；`?tab=quiz` 时直接进小测分段（用于「去练一组小测」深链）。

## 4. 错题本 `/mistakes`

页面骨架：

1. 页头：eyebrow `复习 · MISTAKES`；`h1` **错题本**；副标题 `答错的题自动收在这里，弄懂一道就少一道`。
2. 同一组分段控件（复习队列 / 模块小测 / 错题本），第三项高亮。
3. 工具条（`overflow-x:auto` 的 chips，单行横滚）：
   - 范围：`全部` + `B1…B7`，每个带数量角标（如 `B2 12`）；数量为 0 的模块 chip 置灰但仍可点（点了显示该模块空态）。
   - 状态：`未掌握`（默认）/ `已掌握` / `全部`。
   - 右侧（桌面右对齐、手机换行到下一行）：`重刷全部 N 题` 主按钮（N = 当前筛选下未掌握数量，0 时禁用）。
4. 列表（`data-mistake-row`，每条 `data-chapter-id`）：卡片行，桌面两列布局（左：模块+章号+题干；右：错误次数 + 操作），手机单列。
   - 第一行 meta：`B2 · 2.6` + `第 3 题` + `错 2 次`（`num`）+ `最近 12-12`。
   - 题干：`stem`，最多两行 `line-clamp`。
   - 操作：`看解析`（展开/收起，`aria-expanded`）、`重刷`（就地把这题变成可作答的卡，答对即标已掌握并替换为「已掌握 ✓」）。
   - 解析面板（展开后）：四个选项，正确项 `is-answer` 高亮 + ✓，用户上次选错项标红；`why` 文本；底部链接 `回到原文 · 2.6 <小节名>` → `/c/<id>?sec=<标题文本>`（`encodeURIComponent`，标题取自题目的 `anchor`，去掉 `## ` 前缀；没有 anchor 时只给 `/c/<id>`）。
   - 已掌握行：整行降低对比（`opacity`/muted 文字），右侧 `撤销` 文本按钮。
5. 空态：
   - 完全没有错题（`data-mistake-empty`）：`h2` `错题本还是空的`；说明 `做小测或章末自测时答错的题会自动收进来`；按钮 `去练一组小测` → `/review?tab=quiz`。
   - 当前筛选无结果：一行 muted 文案 `这个范围没有错题`。
6. `重刷全部` → 打开与模块小测同一套会话组件（练习模式），题目池 = 当前筛选的未掌握错题；答对的在结束后逐条置为已掌握（答对即掌握，答错 `wrong+1`）。

题目内容不在错题记录里冗余存储：渲染时按需加载 `src/data/quiz/<chapterId>.json`（并发 ≤4，缓存 Map），拿不到数据时该行显示 `题目数据缺失`，不影响其他行。

## 5. 阅读页：`?sec=` 小节定位

`/c/<id>?sec=<编码后的 h2 标题文本>`：正文渲染完成后，找到 `h2` 文本（`trim` 后）等于该参数的标题，`scrollIntoView({block:'start'})`，并加临时类 `is-flash`（1.6s 蓝色左侧描边或背景闪一下）后移除。保留原有 `#/c/<id>#sec-N` 锚点逻辑不变；两者都存在时 `?sec=` 优先。定位失败不报错、不提示。

## 6. 组件与文件建议（名称可微调，职责必须清楚）

- `src/lib/studyStore.ts`：存储层（1.1–1.4）。
- `src/lib/reviewData.ts`：题池加载与抽样（`loadQuizCached`、`poolForScope(scope)`、`sample(list, n)`、`loadChapterSummary(id)`）、错题 → 题目数据的拼装。
- `src/lib/reviewTypes.ts`（可选）：共享类型。
- `src/components/review/ReviewTabs.tsx`、`ReviewQueue.tsx`、`QuizSession.tsx`、`MistakeRow.tsx`。
- `src/pages/Review.tsx`、`src/pages/Mistakes.tsx`、`src/pages/review.css`（本阶段全部新样式集中在此，命名前缀 `rv-`，避免污染 `reader.css`）。
- 会话组件要求可复用：`QuizSession` 接收 `{questions, mode, onExit, onFinishView}`，错题本「重刷全部」与「重刷本次错题」都用它。

## 7. 视觉与响应式

- 只允许加色于：`--accent-blue`、`--accent-blue-bg`、`--ok`/`--ok-bg`、`--warn`/`--warn-bg`、`--danger`、`--text-*`、`--border-*`、`--bg-*`。
- 卡片：`var(--bg-card)` + `1px solid var(--border-default)` + `var(--r-lg)` + `var(--inner-hl), var(--shadow-1)`；不要阴影堆叠、不要彩虹标签。
- 数字一律 `.num`（等宽 + tabular-nums）。
- 选项按钮：左字母方块 + 文本，`border: 1px solid var(--border-default)`，选中态 `border-color: var(--accent-blue)`，正确 `--ok`，错误 `--danger`；不要大面积色块填充。
- 进度条统一 `.bar`；会话进度条高 3px，顶部 sticky 到 nav 下方（`top: var(--nav-h)`）。
- 动效：切换题/翻面 160–220ms `var(--ease)`，尊重 `prefers-reduced-motion`（已有全局规则）。
- 桌面：内容区 `max-width: 880px` 居中（复习/错题页比阅读页窄，避免长行）；`1440×900` 首屏能看到页头 + 分段 + 概览 + 队列卡。
- 手机 `390`：页头 h1 26px、分段控件三项等分可换行、工具条 chips 单行横滚且 `scrollbar-width:none`、会话卡内边距 16px、选项最小高 48px、评分按钮等宽三列。
- 深色模式必须可读（用 token，不写死浅色 hex）。

## 8. 无障碍与键盘（本阶段硬指标）

- 顶部 `App` 增加跳过链接：`跳到正文`（`sr-only` + 聚焦时显示），目标 `main#main`；所有页面 `main` 带 `id="main"`。
- 所有弹层（搜索、术语、助教、手机菜单、限时退出 alertdialog）：Esc 关闭、打开时焦点进入弹层、关闭后焦点回到触发按钮。
- `:focus-visible` 环不得被新样式覆盖（新组件不要写 `outline:none`）。
- 评分/选项/翻面均可用键盘完成；`aria-live="polite"` 播报进度与判定；判定结果不只靠颜色（同时给 ✓/✗ 文本）。
- 可点区域 ≥44×44px；`aria-expanded` / `aria-controls` / `aria-current` 齐备。

## 9. 自检（每阶段都要跑，结果写进 `V5-PHASE2-RESULTS.md`）

```bash
export PATH=/workspace/toolchain/node-v22.20.0-linux-x64/bin:$PATH
cd /workspace/work/ate-v5-proto
npx tsc -b
npm run build
VERCEL=1 npm run build
node scripts/validate-data.mjs
npm run test:tutor
```

额外手测（可用 `vite preview` + Playwright）：
1. 清空 localStorage → 首页显示首次态 → 学一章闪卡/自评 → 复习中心出现到期项。
2. 故意答错一题 → 错题本出现 → 看解析 → 跳原文定位 → 重刷答对 → 已掌握 → 撤销。
3. 预置 `ate.v3.*` / `ate.v4.*` 旧键 → 刷新 → 新键出现、首页与复习中心读到旧进度、旧键仍在。
4. 桌面 1440×900、手机 390×844：`scrollWidth == clientWidth`，console 0 报错。
