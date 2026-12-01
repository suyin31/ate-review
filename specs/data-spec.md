# ATE 复习网站 · 第一阶段数据工程规格（v1）

本项目把 Notion 笔记 + Drive 蒸馏 + Drive 知识库整理成前端可直接消费的静态数据，
并额外生成「双 AI 交叉核对」的冲突裁决数据与遗留问题文档。

## 0. 原始资料（只读，已全部落地）

| 目录 | 内容 |
| --- | --- |
| `projects/ate-review-web/raw/notion/` | 30 条数据源行导出的 Markdown（`00-写作规则…`、`01-第1站…` … `30-第30站…`），外加 `00-ATE知识地图与复习导航.md`、`01-ATE待确认事项清单.md`；`_raw-*.json` 是 `notion pages inspect` 原始返回 |
| `projects/ate-review-web/raw/distill/` | 25 篇「老师上课录屏蒸馏精讲」`.md`（文件名以 `YYYY-MM-DD HH-MM 标题.md` 开头） |
| `projects/ate-review-web/raw/drive-kb/` | Drive「ATE 知识库」7 个子文件夹的 docx（已转 md）/txt：`00_入口`、`01_基础概念`、`02_LDO与电源原理`、`06_实战调试案例`、`07_代码存档`、`10_MS8000`、`11_测试数据分析与MSA` |

## 1. 站点 → 阶段（stage）与模块（module）映射

`stage` 取 Notion 知识地图「学习站点导航」的 A–E 分组；`module` 取知识地图「学习主线」六步。
前端展示用 module（六大模块）；stage 保留导航分组用于兼容。

| stage | 名称 | 站 |
| --- | --- | --- |
| A | 基础与平台认知 | 1–4 |
| B | 编程与测试方法 | 5–12 |
| C | STS8200 平台 | 13–16 |
| D | GX100 / GX101 与通信 | 17–21 |
| E | 数字测试、平台工程、MS8000 与数据分析 | 22–30 |

| module | 名称 | 站 |
| --- | --- | --- |
| M1 | 基础认知与器件 | 1–4 |
| M2 | 测试程序基础 | 5–7 |
| M3 | 测试原理与流程 | 8–12 |
| M4 | 平台实操 | 13–16 |
| M5 | 产品与通信应用 | 17–21 |
| M6 | 数字测试、MS8000 与数据分析 | 22–30 |

注意：站序没有 24（Notion 只有 29 篇站点笔记 + 1 条写作规则 = 30 行）。

## 2. 站点 Markdown 的实际结构

标题层级为 `##`，数字前缀不稳定，必须按关键词识别：

- `核心一句话`（也出现过 `核心结论`）→ core
- `生活类比` → analogy
- `概念要点` / `原理与概念` → concepts
- `挂回工程` / `工程关联` → engineering
- `易错与自测` → 内部含「易错点：」列表与「自测：」若干编号题，答案以 `> 答案：` 引用块给出
- 末尾一段以 `来源：` 开头的来源与可信度说明 → sources

正文含 `<b>`、`<code>`、`<mention url="…">文字</mention>` 等 Notion 方言：
输出到 JSON 前需要清理成普通 Markdown（`<b>x</b>` → `**x**`，`<code>x</code>` → `` `x` ``，
`<mention url="U">T</mention>` → `[T](U)`），但 `rawMarkdown` 字段保留原文。

## 3. 蒸馏 Markdown 的实际结构

`# 标题` → `## 视频信息`（表格：文件名/时长/录制时间/授课班级/主讲/内容/来源）
→ `## 转录说明` → `## 知识点提要`（`###` 分节，多数带 `(00:00:00–00:00:29)` 时间戳）
→ 可能还有 `## 逐字稿` 等。

- `date` = 文件名前 10 位 `YYYY-MM-DD`
- `fullMarkdown` = 整篇原文（必须完整保留）
- `codeSnippets` = 所有 ``` 代码块（含语言标记、上下文小节标题）
- `keyPoints`（Gemini 提炼，见第 5 节）

## 4. 输出文件（全部落在 `projects/ate-review-web/src/data/`）

### 4.1 `stations.json`
```jsonc
{
  "meta": { "generatedAt": "...", "counts": {"stations": 29, "quizzes": 0, "chunks": 0} },
  "stations": [{
    "id": "S01", "order": 1,
    "station": "第1站 元器件",            // Notion select 原值
    "title": "第1站 · 电子元器件",
    "status": "学习中", "tags": ["重点"], "studyDate": "2026-11-01",
    "notionPageId": "...", "notionUrl": "https://app.notion.com/p/...",
    "stage": {"code": "A", "name": "基础与平台认知"},
    "module": {"code": "M1", "name": "基础认知与器件"},
    "plain": {"headline": "一句话看懂…", "body": "大白话导读 2–4 句"},
    "analogy": {"text": "生活化类比…"},
    "keyPoints": [{"title": "…", "plain": "大白话 1–2 句", "detail": "工程口径（可空）"}],
    "pitfalls": ["…"],                    // Gemini 踩坑清单 + 原文易错点，去重
    "examFocus": ["…"],
    "sections": {"core": ["…"], "analogy": ["…"], "concepts": ["…", "**小标题**", "…"],
                 "engineering": ["…"], "pitfalls": ["…"], "sources": ["…"]},
    "quiz": [{"q": "…", "a": "…", "plain": "大白话解析（可空）"}],
    "codeSnippets": [{"lang": "c", "heading": "…", "code": "…"}],
    "relatedDistillIds": ["D08"],
    "relatedKbDocs": ["…"],
    "charCount": 4551,
    "rawMarkdown": "原文"
  }]
}
```

### 4.2 `distillations.json`
```jsonc
{ "meta": {...}, "distillations": [{
  "id": "D01", "title": "2026-10-12 15-32 FPVI10 板卡详解：…",
  "date": "2026-10-12", "time": "15:32",
  "video": {"fileName": "VID_….mp4", "duration": "…", "className": "…", "speaker": "徐老师", "source": "…"},
  "topics": ["FPVI10", "VI 源"],
  "plain": {"headline": "…", "body": "…"},
  "analogy": {"text": "…"},
  "keyPoints": [{"title": "…", "plain": "…", "detail": "…"}],
  "pitfalls": ["…"],
  "relatedStationOrders": [8, 9],
  "sections": [{"heading": "1. 开场…", "time": "00:00:00–00:00:29", "text": "…"}],
  "codeSnippets": [{"lang": "…", "heading": "…", "code": "…"}],
  "fullMarkdown": "…", "charCount": 106093
}]}
```

### 4.3 `crossIndex.json`
```jsonc
{
  "stages": [{"code":"A","name":"…","goal":"…","stations":[1,2,3,4]}],
  "modules": [{"code":"M1","name":"…","goal":"…","stations":[1,2,3,4]}],
  "crossTopics": [{"topic":"开漏与上拉","stationOrders":[1,17,20],"question":"为什么 SDA/SCL 必须上拉？"}],
  "openQuestions": [{"id":"Q01","priority":"P0","title":"…","detail":"…","stationOrders":[18],"status":"open"}],
  "terms": [{"term":"Cpk","short":"…","detail":"…","sourceDoc":"01_芯片测试名词速查.md"}],
  "codeArchive": [{"name":"xj_code_老师版.txt","path":"raw/drive-kb/07_代码存档/xj_code_老师版.txt","chars":39260,"summary":"…"}],
  "kbDocs": [{"folder":"00_入口","title":"…","path":"…","chars":0,"linkedStationOrders":[]}],
  "driveFolders": [{"name":"00_入口","id":"…","desc":"…","stationOrders":[]}]
}
```
`crossTopics` / `driveFolders` 从知识地图页的「核心交叉索引」「Drive 分类目录」表格解析。
`openQuestions` 从《ATE 待确认事项清单》解析（`- [ ] <b>标题</b>：正文 … 关联：第18站`）。
`terms` 从 `01_基础概念/01_芯片测试名词速查.md` 的表格解析；`detail` 可留空。

### 4.4 `searchIndex.json`
```jsonc
{ "meta": {"chunkCount": 0, "avgChars": 0},
  "chunks": [{"id":"S01-c03", "sourceType":"station|distill|kb|conflict",
              "sourceId":"S01", "order":1, "title":"第1站 · 电子元器件",
              "heading":"概念要点 › 电容：电压不突变", "text":"…",
              "keywords":["电容","ESR","DC Bias"], "priority":1}] }
```
切块规则：按 `###`/`##` 小节切，小节内按段落聚合到 200–450 字；超长段落按句子再切（不切断代码块）。
每个 chunk 的 `text` 前面拼一句上下文前缀（`第1站 · 电子元器件 / 概念要点 › 电容`），便于向量/BM25 检索命中。
`priority`：核心一句话/自测/冲突裁决 = 1，普通小节 = 2，逐字稿/转录说明 = 3。

### 4.5 `conflictsAndClarifications.json`
见第 6 节。

## 5. Gemini（agy 2729）产出：通俗化内容

目录 `projects/ate-review-web/work/enrich/`，一批一个文件：

- `stations-01.json` … `stations-06.json`：`{"items":[{"order":1,"plain":{"headline":"","body":""},"analogy":{"text":""},"keyPoints":[{"title":"","plain":"","detail":""}],"pitfalls":[""],"examFocus":[""],"tags":[""],"quizPlain":["与原文自测题一一对应的白话解析"]}]}`
- `distills-01.json` … `distills-05.json`：`{"items":[{"id":"D01","plain":{...},"analogy":{...},"keyPoints":[...],"pitfalls":[...],"topics":[""],"relatedStationOrders":[8]}]}`

硬性要求：口语化、初中生能懂；不许编造原文没有的参数；`detail` 里才放工程口径数字。

## 6. 双 AI 交叉核对（conflicts）

种子来自《ATE 待确认事项清单》全部条目 + 三处来源互相矛盾之处。

1. `work/conflicts/gemini-proposal.json`：Gemini 对每条给出 `verdict`（倾向结论）、`evidence`（引哪份文档/哪页/哪段代码或哪条物理原理）、`confidence`。
2. `work/conflicts/codex-review.json`：GPT 逐条 `stance`（同意/反驳/部分同意/补充）、`points`、`counterEvidence`。
3. `work/conflicts/final.json`：Gemini（或 codex）在看过对方意见后给 `status`（`consensus` / `needs-hands-on` / `needs-teacher`）、`conclusion`、`basis`、`howToConfirm`（一句话怎么确认）、`plain`（给同学看的大白话）。

最终结构：
```jsonc
{"meta":{"count":0,"consensus":0,"unresolved":0},"conflicts":[{
  "id":"C01","priority":"P0","title":"…","question":"…",
  "stationOrders":[18],"sources":{"notion":"…","driveKb":"…","distill":"…"},
  "positions":[{"side":"gemini","verdict":"…","evidence":["…"],"confidence":"high"},
               {"side":"codex","stance":"部分同意","points":["…"]}],
  "final":{"status":"consensus","conclusion":"…","basis":["…"],"howToConfirm":"…","plain":"…"}
}]}
```

## 7. 遗留问题文档

`projects/ate-review-web/unresolved-questions.md`：只收录 `final.status != "consensus"` 的条目，
每条写：问题是什么 / 哪两处口径冲突 / 缺什么证据 / 上机或问老师怎么一句话确认。面向学生，通俗。

## 8. 校验（`scripts/validate_data.py`）

- 四个主 JSON + conflicts JSON 能 `json.load`
- 站点数 = 29、蒸馏数 = 25、每篇 `fullMarkdown` 长度 > 1000
- 每站 `quiz` ≥ 1、`keyPoints` ≥ 3
- 检索块数、自测题总数、关键词非空
- 所有 `relatedDistillIds` / `relatedStationOrders` 都能在对应集合里找到
- 输出一份 `work/validation-report.json`
