# v4 AI 助教：三模式（本地秒答 / 浏览器 AI / 外部 API）+ 首屏拆包（2026-12-03）

本轮把助教从「先填 API Key 才能用」改成打开即用的三模式，并修掉首屏 1.11 MB 单包的加载慢问题。
已部署：GitHub Pages `gh-pages` `5378115`（线上 `https://suyin31.github.io/ate-review/`），源码 `v4` 分支。

## 一、三模式

| 模式 | 是否要 Key | 依赖 | 说明 |
|---|---|---|---|
| 本地秒答（默认） | 不要 | 站内 458 段 RAG + 44 章 sources + 109 条术语 | 检索后组装，答案全部来自资料原文，单次 25–45 ms |
| 浏览器 AI | 不要 | `@mlc-ai/web-llm` + WebGPU + 约 400 MB 模型 | 电脑 Chrome/Edge；手机/无 WebGPU 显示提示卡 |
| 外部 API | BYOK | OpenAI 兼容接口 | 原逻辑保留，Key 只存 `localStorage` |

- 顶部分段控件带状态灯：本地常亮、浏览器 AI 未加载/加载中/就绪、外部 API 未配置/已连接。
- 打开面板不再弹表单；`localStorage: ate.v4.tutor` 里存过 Key 也会记住，但默认仍进本地秒答。
- 「浏览器 AI」：`src/lib/browserTutor.ts` 内动态 `import('@mlc-ai/web-llm')`，模型 `Qwen2.5-0.5B-Instruct-q4f16_1-MLC`，下载进度回调 + 取消等待 + 卸载；提问前仍走 `retrieve(q,4)` + 当前章正文做上下文，流式输出。

## 二、本地秒答引擎（`src/lib/localTutor.ts`）

1. **检索**（`rank()`）
   - 中文二字组 + 英文/数字整词；IDF 加权，疑问词与停用词组丢弃；
   - 字段加权 section ×2.2、terms ×2.5、text ×1；
   - `src/lib/tutorLexicon.ts` 同义词/缩写扩展（LDO/压差/Dropout、OS/开路短路、Iq/IDDQ、开漏/Open-Drain、Kelvin/四线、8200/T861/GX100/74LS138、Cpk/GRR/PAT/Bin…）；
   - section 标题完全一致 +28；窄实体（GX100/74LS138/8200…）块内 +7；宽实体（LDO/I2C）只 +1.5；
   - 章节级加成按 IDF 加权：标题 min(26, 3.2×ΣIDF)、关键词 min(14, 3×ΣIDF)、问题 min(8, 2×ΣIDF)；当前章节 +1.2。
2. **组装**
   - 结论：how-to 且在测试流程表里命中查询概念时，用该行拼「压差：施加 VIN 3.234 V，负载 300 mA，读 实际输入减实际输出，判 VDO ≤375 mV。」；否则用该章 `oneLine`。
   - 步骤：一行一条测试项（最多 10 条），label 取「OS/VIK/VOUT/LNR/VDO/Iq」，detail 为「施加：… · 读：… · 判：…；否则 → 后果」。
   - 要点：how-to 时排除定义/组成句，优先动作与条件句；参数、易错、术语、代码各按需给。
   - 来源：主来源章节 + 命中 section，另有 1–2 条「接着看」；点按钮 `navigate('/c/x.x')` 并收起抽屉。
   - 未命中：诚实回「本地资料库里暂未直接找到这一问」，给 3–4 个真实可答的建议问题。
3. **数据**：`scripts/build-tutor-sources.mjs` 把 `src/data/sources/*.json` 复制到 `public/tutor/src/`（277 KB），`prebuild` 自动跑；`public/rag/chunks.jsonl` 仍是 458 段。
4. **回归**：`npm run test:tutor` → 14/14 命中、3/3 无关问题判空。

## 三、首屏拆包

- `App.tsx` 路由页 `React.lazy`；`Panels.tsx` 三个面板懒加载；`labs/registry.tsx` 8 个电路懒加载（`LabFallback`）；
- `markdown.ts` 去掉 `eager: true`，44 章按需 chunk（hover/focus 预取）；`Chapter.tsx` 加载中出现静态骨架；
- `vite.config.ts`：`base: process.env.VERCEL ? '/' : '/ate-review/'`（Vercel 根路径 / GitHub Pages 子路径）。

| 指标 | 改前 | 改后 |
|---|---|---|
| 入口 `index-*.js` | 1,110 kB（gzip 404 kB） | 320 kB（gzip 101 kB） |
| 章节 / 电路 / 面板 | 全在入口 | 各自 chunk（单章 3–18 kB） |
| WebLLM | — | 独立懒加载 chunk `lib-*.js` 6.1 MB（gzip 2.2 MB），只在点「加载内置小模型」时下载 |

## 三之补充：环境变化

- `node_modules` 不再是软链到 `../ate-review-v3/node_modules`，改成 v4 自己的真实副本（`@mlc-ai/web-llm` 装进来不会污染 v3）；换机器仍需 `npm install`。
- 新增脚本：`npm run test:tutor`（引擎回归）、`prebuild` 自动同步 `public/tutor/src`。

## 四、已知限制 / 待办

1. **浏览器 AI 在国内的网络风险**：模型权重从 HuggingFace CDN 拉，中国大陆可能连不上；页面已有「加载失败」提示，但没做国内镜像。要不要换镜像或改 CDN 由老大定。
2. 无 GPU 的自测环境只能验证「不支持 WebGPU」分支；真机（Chrome/Edge + 独显/核显）首次加载 400 MB 的行为未实测。
3. 入口 gzip 101 kB，比目标 100 kB 多 1 kB（`ts-fsrs`、react、router 都在入口），要再压需把 FSRS 调度改成按需 import。
4. 本地秒答的排序对「章节标题含稀有词」依赖较强；新增教材后跑一遍 `npm run test:tutor`，命中率掉了就补 `tutorLexicon.ts` 的同义词。
5. Vercel：`base` 已按环境变量切换，构建出的根路径版本验证通过；部署本身需要 Vercel 账号登录（工作区里没有已保存的 Vercel 凭据）。
