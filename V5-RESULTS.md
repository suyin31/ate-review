# ATE v5 原型（gpt-6.3-astra）改动记录

本目录是 `/workspace/projects/ate-review-v4` 的独立副本，分支 `v5-gpt63-proto`，**线上 v4 / GitHub Pages / Vercel 均未改动**。
方案全文见 `/workspace/work/ate-v5-gpt63-plan.md`（架构审计 + 首页 / 阅读页 / 学习流 / 白标四节）。

## 做了什么

### 架构与依赖

- 搜索面板不再静态打包 282 KB 索引：`SearchOverlay` chunk 从 **111.69 kB → 1.63 kB gzip**，索引改为非空输入后 `import()`（独立 `search-*.js`，110.62 kB gzip），空面板零请求。
- RAG 608 条分片拆成 7 个块文件（`public/rag/b1..b7.jsonl` + `manifest.json`），新增 `src/lib/ragStore.ts`：有章号上下文只取所属块（首问实测只请求 `manifest.json` + `b2.jsonl`，85.6 KB 原始），低置信再扩展。原 `chunks.jsonl` 保留作回归基准，客户端不再请求。实测首问仍是 13/14 命中（与改动前一致）。
- 移除 `@types/three` 等 7 个无引用依赖。
- 方案里查清：`lib-*.js` 6.1 MB 是 `@mlc-ai/web-llm` 内联的两段 WASM（占 91.7%），本身已只在点「加载模型」时加载；59 章正文/题库/图解原本就是按章分包（3.7–18 kB/章），不属于待优化项。

### 白标（卖给培训机构）

- `src/config/brand.ts` + `public/brand.json`：机构、课程、班期、联系人、主色、备案、description，可运行时覆盖（`fetch(BASE_URL + brand.json)`），主色写 `--accent-blue`，同步 `document.title` 与 meta description。换机构只改 `public/brand.json`。说明见 `BRAND.md`。

### 首页

- 品牌 Hero（机构 · 班期 / 课程名 / 一句定位 / 唯一推荐动作）+ 今日复习卡（首次 / 今日已清空 / N 张待复习 三态真实数据）+ 四步学习循环 SVG + 七模块学习路径（编号、章数、时长、进度、状态胶囊）+ 真实统计条 + 白标页脚。
- 首屏动线：有到期先复习，否则续读，首次从第一课开始。

### 阅读页

- 章首概览卡：约 N 分钟 · N 个小节 · 含交互电路 + 核心结论 + 小节 chips（单行横滚，末尾固定「全部 N 节」）。
- 长章（≥15,000 B，如 5.5）：左侧目录分 4 组，顶部 sticky「第 N/M 节 · 小节名」。
- 阅读进度按正文高度计算，支持「上次读到 · 继续」；切章回顶不串位置。
- 修掉真实排版 bug：5.5 的四列测试项表被 `param-risk` 拆成「黄色风险块 + 错位单元格」，现还原为语义化四列表。
- 章末闭环：随堂自测（可收起）→ 核心概念闪卡（整卡可翻面、记住/再看看）→ 本章自评 → 上下章。
- 选中正文 ≥5 字浮出「问助教」，带章号 + 小节 + 选文打开抽屉。
- 3.4 / 2.8 的交互实验移到对应分析段之后；手机端实验卡自适应高度、无多余空白。

### 助教

- 抽屉补来源说明、3 个快捷提问（填入不发送）、Enter/Esc 提示。
- 浏览器 AI 加 `hf-mirror` 兜底：主源 `mlc-chat-config.json` 5 秒探测失败才切镜像一次，双源失败回本地秒答并给重试；抽屉显示下载进度与实际来源。**未实机下载模型验证**（本轮无网络下载）。

## 实测

| 项目 | 结果 |
|---|---|
| `tsc -b` | 零报错 |
| `npm run build`（Pages base `/ate-review/`） | ✓ 12.10s |
| `VERCEL=1 npm run build`（根路径） | ✓ 12.50s |
| `node scripts/validate-data.mjs` | 7 blocks / 59 chapters / 141 terms / **136109 汉字** / 755 facts / 78 code blocks / 85 sources / **608 chunks** / 模糊召回 74/79 |
| `npm run test:tutor` | 命中 13/14、无关判空 2/3（与改动前基线相同；`帮我写一首诗`、`ctx 5.4` 两个用例本来就是 FAIL，本轮未碰） |
| 桌面 1440×900 | 全部页面 `scrollWidth == clientWidth`，console 0 报错 |
| 手机 390×844 | 同上，零横向滚动 |
| 首屏 `index-*.js` | 107.09 kB gzip（v4 为 104.80 kB，增加的是首页新组件） |

## 看/跑

```bash
cd /workspace/work/ate-v5-proto
export PATH=/workspace/toolchain/node-v22.20.0-linux-x64/bin:$PATH
npm run build && npm run preview        # base /ate-review/
# 或根路径实拍（qa 脚本用这个）：
VERCEL=1 npm run build && VERCEL=1 npx vite preview --port 4190
python3 qa/shoot_final.py v5            # 14 张实拍到 shots/v5-*.png
```

## 交付实拍（`shots/`，均为 DPR2 视口实拍）

| 文件 | 内容 |
|---|---|
| `v5-home-desktop.png` / `v5-home-mobile.png` | 新版首页：品牌 Hero、今日复习卡、学习循环、七模块路径 |
| `v5-ch34-top-desktop.png` / `v5-ch34-top-mobile.png` | 交互电路章 3.4 章首概览（含「含交互电路」标记与 11 节 chips） |
| `v5-ch34-lab-desktop.png` / `v5-ch34-lab-mobile.png` | 推挽 vs 开漏实验嵌在阻值分析段之后 |
| `v5-ch34-end-desktop.png` / `v5-ch34-end-mobile.png` | 章末闭环：随堂自测展开 + 闪卡背面 + 评分 |
| `v5-ch55-top-desktop.png` / `v5-ch55-top-mobile.png` | 超长章 5.5 章首概览、四组目录、sticky 进度 |
| `v5-tutor-desktop.png` / `v5-tutor-mobile.png` | 助教抽屉空态（本地秒答 / 浏览器 AI / 外部 API） |
| `v5-search-desktop.png` / `v5-search-mobile.png` | 模糊搜索「LDO 压差」结果 |
| `_intermediate/` | 迭代过程图，可忽略 |

## 还没做（Phase 2 建议）

> 2026-12-12 更新：下面第 1–2 项已在第二阶段完成，见 `V5-PHASE2-RESULTS.md`（复习中心、错题本、`ate.v5.*` 存储统一与旧键迁移、无障碍加固）。

1. 复习中心：跨章到期队列一键清理、错题本（需先记录逐题作答）、模块限时测。
2. `studyStore` 统一 `ate.v5.*` 命名空间与旧键迁移（当前仍写 `ate.v3.*` / `ate.v4.*`，语义未变）。
3. 离线层：Service Worker + 版本化缓存（方案 §RAG 离线）。
4. 镜像/模型实机联测（主源超时、镜像 403、显存不足）。
5. 无障碍与键盘全量巡检、`index.html` 静态 description 由 brand 生成。
