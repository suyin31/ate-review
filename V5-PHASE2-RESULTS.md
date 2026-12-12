# ATE 复习站 v5 · 第二阶段（复习中心 / 错题本 / 存储统一）交付记录

分支 `v5-gpt63-proto`，基于 Phase 1 成果 `4bfb783`。**未合并、未推送**，线上 v4 / GitHub Pages / Vercel 均未改动。
施工依据：`V5-PHASE2-SPEC.md`。所有业务代码由 `codex-vps exec -m gpt-6.3-astra` 实现，工头只做设计、拆单与验收。

## 一、交付内容

### 1. 跨章复习中心 `/review`
- **一键连续刷完到期队列**：章卡（4 档 FSRS 里取 `again / hard / good` 三档）与术语卡（认识 / 不认识）按到期先后混排，进度「已清 x / N」、`1/2/3` 键评分、Space 翻面、Esc 结束、`跳过` 换到同类队尾；完成态「本轮清空」给出章卡 / 术语卡 / 跳过三格统计与下一张到期时间。
- 队列卡显示到期清单预览（章号 + 章名 + 「x 天前到期」，最多 5 条 + 术语卡汇总），无到期时给出「下一张章卡/术语卡 x 后到期」。
- **模块小测**：范围 `全站` / `B1–B7`，一次 10 题随机抽题；两种模式：
  - `练习`：点选即判 + 解析，答错立刻进错题本；
  - `限时测 · 5 分钟`：可改选、可来回，交卷后统一看解析，倒计时归零自动交卷（已用假时钟实测自动交卷）。
- 结果页：得分、评语（复用 `mapScore` 四档）、用时、错题逐条解析、`重刷本次错题`、`查看错题本`。
- 首页「今日待复习」卡主按钮统一指向 `/review`，并显示「错题本 K 题」。

### 2. 错题本 `/mistakes`
- 章末自测与复习中心小测的**逐题作答都会被记录**，答错自动收录（`recordAnswer`）。
- 按模块（全部 + B1–B7，带数量）与掌握状态（未掌握 / 已掌握 / 全部）筛选；`重刷全部 N 题`进入整场练习。
- 每行：模块 · 章号 · 第几题 · 错几次（≥2 次标黄）· 最近日期；`看解析`展开四选项（正确项 ✓、上次错选 ✗）+ `why` + `回到原文` 深链。
- `重刷`就地作答：答对即 `mastered=true` 并移出未掌握列表，可在「已掌握」里 `撤销`。
- 「回到原文」链到 `/c/<章号>?sec=<小节标题>`，阅读页滚动定位并闪一下（1.6s），`#sec-N` 旧锚点逻辑不变。

### 3. `studyStore` 存储统一与迁移
新键（全部写入都在 `src/lib/studyStore.ts`）：

| 用途 | 键 |
|---|---|
| 章卡 FSRS | `ate.v5.card.<chapterId>` |
| 上次读到 | `ate.v5.last` |
| 章末自测 | `ate.v5.quiz.<chapterId>` |
| 术语卡 FSRS | `ate.v5.f.<chapterId>.<cardId>` |
| 错题 | `ate.v5.m.<chapterId>.<qid>` |
| 迁移标记 | `ate.v5.meta.migration` |

- 启动时 `migrateLegacy()` 扫一遍 `ate.v3.*` / `ate.v4.*`，**目标键不存在才复制**，校验沿用原 `restore()` 规则（state、数值字段、日期），非法键跳过计数。
- **旧键保留不删**：线上 v4 仍可读，老用户不会因为打开原型而丢进度；v5 写入后新键优先，不会被旧值覆盖。
- 主题 / 助教配置 / 搜索历史 / 阅读位置也收进同一个 store（`ate.v5.theme`、`ate.v5.tutor`、`ate.v5.search.recent`、`ate.v5.readpos`），各自保留旧键回退读取。

### 4. 收尾加固
- 跳过链接（`跳到正文`，聚焦时可见，目标 `main#main`，Enter 后落到 `#main`）、全部页面补 `id="main" tabIndex={-1}`。
- 面板焦点管理：打开前记录触发元素，关闭后焦点回归（搜索 / 术语 / 助教 / 手机菜单）。
- 新页面键盘：`1–4` 选项、`Enter` 下一题、`Esc` 退出（限时测退出需二次确认，`role="alertdialog"`）、队列评分 `1/2/3`、`Space` 翻面。
- 白标页脚抽成 `src/components/Footer.tsx`，首页 / 复习中心 / 错题本共用，字段全部来自 `brand.json`。

## 二、实测

| 项目 | 结果 |
|---|---|
| `npx tsc -b` | 零报错 |
| `npm run build`（Pages base `/ate-review/`） | ✓ 13.24s |
| `VERCEL=1 npm run build`（根路径） | ✓ 12.39s |
| `node scripts/validate-data.mjs` | 7 blocks / 59 chapters / 141 terms / 136109 汉字 / 755 facts / 78 code / 85 sources / 608 chunks / 模糊召回 74/79（与改动前一致） |
| `npm run test:tutor` | 13/14、判空 2/3（与改动前同基线；`帮我写一首诗`、`ctx 5.4`、`LDO 压差` 三个用例本来就是 FAIL） |
| 首屏 `index-*.js` | 107.49 kB gzip（Phase 1 为 106.93，v4 基线 104.80） |
| `Review-*.js` / `Mistakes-*.js` | 9.76 / 6.33 kB（gzip 3.80 / 2.63），按路由懒加载 |

Playwright（`qa/phase2_check.py`，桌面 1440×900 + 手机 390×844，DPR2）：

| 链路 | 结果 |
|---|---|
| 预置 `ate.v3.*` / `ate.v4.*` 旧键 → 首页 / 复习中心读到旧进度 | 迁移 6 键、跳过 1 条非法键、旧键全部保留；首页显示 `8 张待复习 / 到期术语卡 4 · 到期章卡 4 / 错题本 3 题` |
| 队列：开始 → 翻面 → 评分 → 进度 +1 → 全部刷完 | 完成态 `本轮清空｜章卡 3 · 术语卡 4 · 跳过 0｜下一张 10 分钟后到期`；返回后 `今日已清空 / 下一张术语卡 10 分钟后到期` |
| 队列：`跳过` | 1.1 → 2.6 换卡，进度 `已清 0 / 2` 不变 |
| B2 练习小测（第 1 题故意答错，其余正确） | 得分 9/10、`✗ 答错了` 解析正常、错题写入 `ate.v5.m.*` |
| 限时测 | 计时 04:59 → 04:57 递减；假时钟快进 320s 后自动交卷，`得分 0 / 10 · 用时 05:00` |
| 错题本 | 行数正确、按模块/状态筛选、`看解析` 展开（正确项 ✓ / 错项 ✗ / why）、`回到原文` 带 `?sec=` 且阅读页出现 `h2.is-flash` 并滚动 |
| 单题重刷 → 已掌握 → 撤销 | `mastered` 落库、行移出未掌握、已掌握筛选可见、撤销后回到未掌握 |
| 章末自测答错 | `ate.v5.m.2.6.2.6-q1` 写入（`Quiz.tsx` 只加了记录，UI 与评级逻辑未变） |
| 跳过链接 / 焦点回归 | Tab 首站 `skip-link`，Enter 落到 `main`；打开搜索 Esc 关闭后焦点回到 `.nav-search` |
| 横向溢出 / console | 所有页面与交互态 `scrollWidth == clientWidth`，console 0 报错 |

深色模式：`shots/dark-review-*.png`、`shots/dark-mistakes-*.png` 复核可读。

## 三、实拍（`shots/`，DPR2 视口实拍）

| 文件 | 内容 |
|---|---|
| `v5-review-desktop.png` / `v5-review-mobile.png` | 复习中心：概览条 + 到期队列 + 到期清单预览 |
| `v5-mistakes-desktop.png` / `v5-mistakes-mobile.png` | 错题本：统计、模块/状态筛选、错题行 |
| `v5-home-desktop.png` / `v5-home-mobile.png` | 首页：今日复习卡（到期数、错题本入口）、导航「复习」蓝点 |
| `v5-queue-front-*` / `v5-queue-back-*` | 队列会话：章卡正面 / 翻面后结论 + 三档评分（含 1/2/3 键提示） |
| `v5-review-done-*` | 完成态「本轮清空」 |
| `v5-quiz-setup-*` / `v5-quiz-practice-*` / `v5-quiz-result-*` | 小测设置 / 练习模式判定 + 解析 / 结果页 |
| `v5-quiz-timed-*` / `v5-quiz-timed-result-*` | 限时测倒计时 / 结果页 |
| `v5-mistakes-detail-*` / `v5-mistakes-mastered-*` | 错题解析展开 / 已掌握筛选 |
| `v5-chapter-jump-desktop.png` | 从错题「回到原文」跳到 `2.4` 对应小节 |
| `v5-review-first-*` / `v5-mistakes-first-*` / `v5-home-first-*` | 首次使用（空存储）的队列空态、错题本空态、首页首次态 |
| `dark-review-*` / `dark-mistakes-*` | 深色模式 |

## 四、没做 / 已知限制

1. **未合并、未推送**：按任务要求等用户看完实拍再上线；`dist/` 当前是 Pages 基线产物。
2. 限时测自动交卷用 Playwright 假时钟验证，没有真机等满 5 分钟。
3. 复习队列的章卡背面要现取该章正文里的「核心结论」（懒加载，弱网首帧显示「正在取章节结论…」）；术语卡释义按章读取 `src/data/quiz/<章>.json`，缺数据时显示「释义缺失」。
4. 错题记录只存 `chapterId + qid + 选择 + 次数`，题干/解析在渲染时按章加载，避免 localStorage 膨胀；换题库版本后旧 qid 找不到题目会显示「题目数据缺失」。
5. 白标仍只覆盖页面文案、页脚与主色（`public/brand.json`），没有多机构构建产物。
6. 离线层（Service Worker + 版本化缓存）仍未做，建议放到下一阶段。
