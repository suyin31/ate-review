# ATE 复习台

线上地址：**https://suyin31.github.io/ate-review/**

顶策 50 期集训的复习站：7 个真实项目阶段（P1 基础 → P7 MS8000 与量产数据分析）为主线，四大维度（机台 / 芯片 / 测试项 / 注意事项）随时切换，4 张可点按的交互电路与时序图解，41 道自测题 + `ts-fsrs` 间隔重复复习，外加一个可自带 API Key 的本地 RAG 助教。

- 技术栈：Vite + React 19 + TypeScript + Tailwind v4，`ts-fsrs`，`marked`
- 数据：`src/data/*.json`（29 站笔记 / 25 篇课堂精讲 / 16 个测试项 / 33 段真实测试代码 / 23 条冲突核对 + 2026-12-01 原厂核实定论）
- 改完数据：`npm run prepare-data && npm run build`，再把 `dist` 推到 `gh-pages` 分支
- 设计规范：`DESIGN.md`；工程契约：`SPEC.md`

## 数据层说明（第一阶段）

这一层只做数据：把 Notion 学习笔记、Drive 的课程蒸馏和 Drive「ATE 知识库」整理成前端可以直接吃、也能被网站内置 AI 做本地 RAG 检索的静态文件。前端页面还没写。

这一层只做数据：把 Notion 学习笔记、Drive 的课程蒸馏和 Drive「ATE 知识库」整理成前端可以直接吃、也能被网站内置 AI 做本地 RAG 检索的静态文件。前端页面还没写。

## 目录

```
projects/ate-review-web/
├─ raw/                    原始资料（只读留档，未脱敏，别直接发布）
│  ├─ notion/              29 站笔记 + 写作规则 + 知识地图 + 待确认清单（另有 _raw-*.json）
│  ├─ distill/             25 篇上课录屏蒸馏精讲（.md 全文）
│  └─ drive-kb/            Drive「ATE 知识库」：00/01/02/06/07/08/09/10/11 各子库的 md/txt
├─ work/                   中间产物（Gemini 通俗化结果、冲突核对过程、校验报告）
│  ├─ enrich_input/        喂给模型的清洗稿（station-XX.md / distill-XX.md）
│  ├─ enrich/              Gemini 产出的通俗导读、测试项、代码注释
│  ├─ conflicts/           双 AI 交叉核对的三轮记录（gemini-proposal / codex-review / final）
│  ├─ code-snippets.json   抽出的 33 段真实测试代码
│  └─ validation-report.json
├─ scripts/                可复跑的流水线
│  ├─ extract.py           原始资料 → enrich_input
│  ├─ enrich_gemini.py     调 agy（Gemini 4）写通俗内容（可断点续跑、可并发）
│  ├─ extract_code.py      抽代码片段
│  ├─ sanitize.py          脱敏规则
│  ├─ build.py             汇总 → src/data/*.json
│  └─ validate.py          结构校验
├─ src/data/               ★ 前端直接用的数据
└─ unresolved-questions.md ★ 仍需上机/问老师的 21 个问题（给人看）
```

重跑全部数据：在 `/workspace` 下依次执行
```
python3 projects/ate-review-web/scripts/extract.py
python3 projects/ate-review-web/scripts/extract_code.py
python3 projects/ate-review-web/scripts/build.py
python3 projects/ate-review-web/scripts/validate.py
```
Gemini 那一步需要带 `HOME=/workspace/tmp/agy-test-2729` 走 `agy-vps`（VPS 代理，别裸连）：`python3 scripts/enrich_gemini.py --kind stations --batch-size 2 --parallel 3`。

## 数据文件

| 文件 | 内容 | 体量 |
| --- | --- | --- |
| `stations.json` | 29 站笔记：通俗导读 + 类比 + keyPoints（带 `dim`）+ 踩坑 + 原文分节 + 自测题（含白话解析）+ 阶段/前置 + 维度 + 关联蒸馏/知识库/测试项/代码 | 0.57 MB |
| `distillations.json` | 25 篇课程精讲：视频信息 + 通俗导读 + keyPoints + 知识点小节（带时间戳）+ 代码片段 + 全文 | 2.57 MB |
| `testItems.json` | 16 个测试项：**为什么测（物理意义+失效模式）** + 怎么测 + 判据 + 踩坑 + 关联站 | 0.03 MB |
| `codeSnippets.json` | 33 段真实代码（8200 API/PGS、GX100 I2C/单总线、S100 .prj/.prg/.sd/.tim、MS8000 C++）+ 大白话注释 | 0.06 MB |
| `crossIndex.json` | 7 阶段目录（含前置依赖）、四大维度索引、交叉主题、23 条待确认事项、术语 27 条、代码存档、知识库文档索引 | 0.05 MB |
| `conflictsAndClarifications.json` | 23 条双 AI 交叉核对：冲突点 / 双方判断与依据 / 最终裁决（共识 2、上机 6、问老师 15） | 0.06 MB |
| `searchIndex.json` | 4101 个检索块（站 347、蒸馏 2827、知识库 848、冲突 51、测试项 16、代码 12），带 heading/dimension/stageCode/priority | 6.60 MB |

## 站点字段速查（`stations.json`）

```
id/order/station/title/status/tags/studyDate/notionPageId/notionUrl
stage {code P1–P7, name, index}     prerequisites [P1…]      ← 真实项目递进，不是站号顺序
plain {headline, body}              analogy {text}            ← 先看的通俗层
keyPoints [{title, plain, detail, dim}]   pitfalls []   examFocus []
dimensions [] / dimensionLabels {}                            ← machine/chip/test/caution
sections {core, analogy, concepts, engineering, pitfalls, sources}  ← 按需展开的硬核层
quiz [{q, a, plain}]                 codeSnippets [] / codeSnippetIds []
testItemIds []  relatedDistillIds []  relatedKbDocs []
charCount  rawMarkdown（已脱敏）
```

## 阶段主线（7 段，前端左栏就用这个）

| 阶段 | 名称 | 站 |
| --- | --- | --- |
| P1 | 基础知识 | 1,2,3,4,5,6,7,8,11,12 |
| P2 | T861 的 LDO | 23 |
| P3 | 8200 的 LDO | 13,14,15,16,25,26 |
| P4 | 8200 的 TLV70233 | 9,10 |
| P5 | 8200 的 GX100 与 GX1831 | 17,18,19,20,21 |
| P6 | S100 的 74LS138 | 22 |
| P7 | MS8000 与量产数据分析 | 27,28,29,30 |

第 10 站「上机调试」原始清单里没点名，按内容归到 P4（紧接七项测试流程）；第 9 站「七项测试流程」也放在 P4。

## 四大维度

`machine` 机台讲解 / `chip` 芯片讲解 / `test` 测试项讲解 / `caution` 注意事项。
站、蒸馏、测试项、代码、检索块都带 `dimensions`；检索块另有单一 `dimension` 便于过滤。

## 给前端的三条约定

1. **先通俗、后硬核**：卡片上先渲染 `plain.headline` + `analogy`，`sections` 与 `rawMarkdown` 放进「展开原文」。
2. **不要首屏加载 `distillations.json` / `searchIndex.json`**（2.57 MB / 6.60 MB），按站/篇懒加载；首页只读 `crossIndex.json` + `stations.json` 的轻量字段。
3. **本地 RAG**：拿用户问题先过 `searchIndex` 的关键词（中文分词 + `keywords` 字段），取 4–6 个 `priority` 最小的块拼上下文，再交给模型回答；块里已带 `context` 前缀，不要再补标题。

## 脱敏

站、蒸馏、测试项、代码说明、检索块都已过 `sanitize.py`：真实姓名/昵称/学号/班级点名/课堂训话一律清除，个人失误改写成「常见的操作失误是……」这类通用说法。`raw/` 下的原始文件保持原样，不要直接拿去发布。
