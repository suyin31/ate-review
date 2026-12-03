# ATE v3 样板 · 实施记录（2026-12-02）

线上：https://suyin31.github.io/ate-review/
仓库：`suyin31/ate-review`（`gh-pages` 部署，源码 `v3-three` 分支）
本地工程：`projects/ate-review-v3/`（Vite + React 19 + TS + three 0.187 + @react-three/fiber 9 + drei 10 + react-router-dom 7 + marked + ts-fsrs）

## 分工

### 前端 / 视觉 / 交互 —— 全部 `kiro-cli-vps`（claude-opus-5.5）
- K1a 外壳：`styles/tokens.css`、`global.css`、`main.tsx`、`App.tsx`、三个页面骨架
- K1b 书模：`scene/bookTextures.ts`（Canvas 程序化封面/纸口/书脊/纸纹）、`scene/BookModel.tsx`（硬壳、壳唇、书脊、纸页叠层）
- K1c 场景：`scene/BookStage.tsx`（Canvas、三点光、Environment+Lightformer、ContactShadows、视差）、`SceneFrame.tsx`
- K2/K2b/K2c/K5/K9 翻开：`scene/OpenBook.tsx`、`components/Spread.tsx`、`spread.css`、`DeskPage.tsx` 状态机
- K3a 学习台：`app/TopBar.tsx`、`pages/ChapterPage.tsx`、`BlockPage.tsx`、`reader.css`
- K3b 面板：`components/Sheet.tsx`、`SearchOverlay.tsx`、`TermsSheet.tsx`、`TutorSheet.tsx`、`app/Panels.tsx`
- K4 电路：`labs/KelvinLab.tsx`、`LabFrame.tsx`、`labs.css`、`registry.tsx`、`public/labs/push-pull.html`（参考 HTML 移植+换肤）
- K6/K11：`pages/LabPage.tsx`、lab 高度自适应、入口链接
- K7/K8：搜索索引取值修复、Spotlight 同步计算、手机端防穿透

### 教材正文 —— `2729` 的 `agy-vps`（gemini-4-carbon-medium）
- 1.1 / 1.2 / 1.3 / 1.4 四章写完（1.2–1.4 各拆前后半段两次调用后拼装）
- 每段 250s 上限，单章一次跑不完，全部落盘为分半段再 `cat` 合并

### 数据 / 算法 / 索引 —— `codex-vps`（gpt-6.2-astra）
- C1：`src/data/blocks.json`（5 块 44 章）、`terms.json`（90 条）、44 个 sources 骨架、`scripts/validate-data.mjs`
- C2 b1/b2/b3/b4b5：44 章 `src/data/sources/*.json` 全量事实包（facts/numbers/tables/code/pitfalls/pending，带来源路径）
- C3：`scripts/build-search-index.mjs`、`src/data/search-index.json`（44 文档 + 拼音/首字母）、`scripts/build-rag.mjs`、`public/rag/chunks.jsonl`（282 片）、`src/lib/search.ts`、`study.ts`（ts-fsrs）、`retrieval.ts`
- C4：`src/lib/markdown.ts`（front-matter、`:::lab`、`:::note`、表格包裹、H2 目录）

### 协调 / 规格 / 验收 —— 主协调（我）
- `work/ate-v3-build/specs/*`：数据契约、前端总规格、章节写作规范、每个 CLI 的任务书
- 全部 build、Playwright 实拍、部署、线上校验

## OJO
本轮**没有调用 ojo 插件**（未消耗任何 OJO 积分）。视觉参数直接来自用户认可的两份材料：视频帧（深色桌面+米白精装书）与 `attachments/2026-12-02/推挽vs开漏…html` 的方法论；Apple 风来自 HIG token，没有套 OJO 纸感。

## 已知限制
1. 3D 翻开后的书页仍是素纸（中缝阴影+浅 V），1.5s 后由 DOM 目录接管；未做真实纸页弯曲/翻页粒子。
2. 切块是淡入淡出，不是 3D 翻页（规格里允许的降级实现）。
3. 2–5 块正文未写（`ready:false`），只有目录与结构化资料包。
4. 推挽电路是 iframe 移植，外部依赖只剩这一页；Kelvin 是原生 React SVG。
5. 环境里 `tsc -b` 多线程会偶发 `newosproc`（Go 运行时），构建用 `./node_modules/.bin/vite build` 或 `tsc -b --singleThreaded`。
