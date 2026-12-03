# ATE Lab · v4 整站收尾说明

在已拍板的 OJO《整站设计规范 v1.0》样板基础上，把 v4 从「样板」补成「整站可用」：
修排版瑕疵、补全站索引、迁回 8 张交互电路、迁回 AI 助教、处理三列表里的长函数调用。
**数据线（v3 44 章重洗）还没洗完，所以本轮没有合入新教材、没有 build-search-index、没有部署。**

## 运行

```bash
cd projects/ate-review-v4
npm run dev                      # 本地开发
npm run build                    # 已通过：tsc 0 报错 + vite 构建成功
npm run preview -- --host 127.0.0.1
```
`node_modules` 是软链到 `../ate-review-v3/node_modules`；换机器先 `npm install`。

## 路由

| 路径 | 页面 |
|---|---|
| `/` | 首页 |
| `/chapters` | **新增**：5 模块 44 章总览索引（模块跳转、每章问题与时长、实验标记、单章进度） |
| `/c/:chapterId` | 学习页 |
| `/block/:blockId` | 模块页 |
| `/labs` | **新增**：8 张交互电路总览 |
| `/labs/:labId` | 单张实验 |

## 本轮改了什么

1. **首页空格**：`五 个模块，一条学习路径` → `五个模块，一条学习路径`（数字为 5 时直接输出中文数词，不再拼空格）。
2. **全站章节索引**：首页「查看全部章节 →」与「浏览全部」都进 `/chapters`；顶栏新增「全部章节」。模块跳转用按钮 `scrollIntoView`（HashRouter 下 `#锚点` 会改掉路由，不能用）。
3. **8 张交互电路全部迁入** `/labs/:labId` 与对应章节的 `:::lab` 位：
   | lab id | 章节 | 组件 | 来源 |
   |---|---|---|---|
   | `n1` | 1.3 | `labs/TesterLab.tsx` | v3 判定逻辑重写为 v4 语气（板卡 DVI1/DVI2/PVI3 规格不变） |
   | `kelvin` | 1.4 | `labs/KelvinLab.tsx` | v4 样板里已审过的版本（未改） |
   | `vi` | 2.7 | `labs/agy/ViQuadrantLab.tsx` | 本地 AGY 参考版**原样**迁入 |
   | `ldo` | 2.8 | `labs/agy/LdoDropoutLab.tsx` | 同上 |
   | `cbit` | 2.11 | `labs/agy/CbitLab.tsx` | 同上 |
   | `i2c` | 3.2 | `labs/agy/I2cLab.tsx` | 同上 |
   | `onewire` | 3.3 | `labs/agy/OneWireLab.tsx` | 同上 |
   | `pushpull` | 3.4 | `labs/LabFrame.tsx` + `public/labs/push-pull.html` | 本地 AGY 原版单文件 HTML（文件未改） |
   - AGY 组件取的是 `projects/ate-review-web-k2` 那份（纸色画布 `#EDE8DB` + 钢蓝 `#3D6E8A` + 深色示波器面板），也就是他 12-02 04:19 看过的那版截图（12-03 Kelvin 也从这份原样复制进来）；`ate-review-web` 里 11:00 之后的同名文件被改成了「白画布 + Apple 蓝 + 浅色示波器」，不是他认可的样子，没用。
   - 适配层只有两处，都在 `labs/agy/labs.css` 顶部：① AGY 的变量名接到 v4 token；② 画布内文字/元件颜色钉在纸色上（暗色主题下 `fill="var(--ink)"` 不会变白）。
   - 画布高度按 v4 列宽放大：`clamp(220px, 40vw, 420px)`（原版固定 220px，在 720/840 宽的列里会挤成一条）。
   - `push-pull.html` 一个字没改：外层用 MutationObserver 把整站亮/暗同步到 iframe 的 `data-theme`，并在暗色下把站点底色填给 iframe（否则浏览器会给透明 iframe 铺白底）；iframe 里切 tab 会重新量高。
4. **AI 助教**（`components/TutorSheet.tsx`）按 v4 暖米白 + 工程蓝迁回：
   - 入口：顶栏「AI 助教」（手机菜单 + 学习页顶栏「助教」）。
   - 自带 key（BYOK）：接口地址 / 模型 / API Key，存在本机 `localStorage: ate.v4.tutor`，不上传。
   - 上下文 = 当前章节正文（前 3000 字）+ RAG 检索 `public/rag/chunks.jsonl`（`lib/retrieval.ts`）4 段。
   - 错误都翻成人话（key 不对 / 模型名不对 / 额度用完 / 跨域连不上）。
5. **三列表里的长函数调用**：`lib/markdown.ts` 里，3 列表格中长度 ≥24 且含 `(` 的行内代码不再塞进单元格，单元格只留「代码 n」小标，函数调用统一排到表格下方的深色代码条（带行名与复制）。四段式参数卡的表不受影响；`ic-wrap` 横向滚动条在表格里已不再出现（2.6/1.6/2.10/3.6/3.7 等验证过）。

## 数据（还没合）

- `src/data` 仍是 12-02 的副本；`handoffs/🧹-codex-按-老师课堂视频蒸馏-主线重洗-44-章教材` 12:51 还在写 1.1–1.3，**远未洗完**。
- 所以本轮**没有**跑 `build-search-index` / `build-rag`，也**没有** push 或部署，线上还是上一版。
- 洗完之后的合入顺序（在 v4 目录里）：

```bash
cp ../ate-review-v3/src/data/chapters/*.md src/data/chapters/
cp ../ate-review-v3/src/data/blocks.json ../ate-review-v3/src/data/terms.json src/data/
cp -r ../ate-review-v3/src/data/sources/. src/data/sources/
node scripts/build-rag.mjs && node scripts/build-search-index.mjs
npm run build
```
  （新版教材如果加了新的 `:::lab`，占位会自动挂到 `labs/registry.tsx` 里已有的 id；换台 `lab` id 才需要动 registry 和 `labs/meta.ts`。）

## 已知偏差 / 待老大定

1. ~~Kelvin 的风格和另外 7 张不统一~~（2026-12-03 已统一并上线）：`kelvin` 换成 `agy/KelvinLab.tsx`（AGY 原版纸色画布 + 钢蓝/赤陶 + 深色示波器，几何/配色/公式一字未改），旧灰底折线版 `labs/KelvinLab.tsx` 与其 `.kl` 样式已删。实拍见 `shots/v4-kelvin-deploy/`。
2. `pushpull` 仍是 iframe：主题已跟随，但字号/间距不跟 v4 的 token 走。
3. 没有 `:::lab` 占位的章节（1.3/2.7/2.8/2.11/3.2/3.3）把实验接在正文末尾「动手试试」一节；数据线重洗后若加了占位会以占位为准。
4. 手机学习页顶栏没有搜索入口（原来就没有，只有 目录/助教/术语）。
5. 平板 768–960 宽看正文时全局导航隐藏（沿用原来的 `body.is-reading` 规则）。
6. 计划里提到的「74LS138 译码器」「T861 vs 8200」两张电路，v3 和 AGY 参考版里都没有对应组件，本轮没有凭空造；要做需要单开一单。

## 实拍

`shots/v4-complete/`（1440×900 2x / 390×844 3x，全部无横向溢出、无控制台报错）：
- 01 首页 · 02 全部章节（含整页）· 03 实验室总览
- 04–11 八张实验（n1 / vi / ldo / cbit / i2c / onewire / kelvin / pushpull，11b 为推挽第 3 个 tab）
- 12 2.6 学习页 · 13 2.11 章末实验 · 14 3.2 章内实验 · 15 1.3 章末实验
- 16/17 AI 助教（桌面/手机，配置页）· 20 助教对话（含报错样式）
- 18 三列表代码条（桌面/手机）· 19 章内实验嵌入（桌面/手机）· 25 1.4 章内 Kelvin · 26 3.4 章内推挽
- 21 暗色实验 · 22 暗色学习页 · 23 暗色首页 · 24 暗色推挽（24b iframe 单拍）
- `m-*` 为同批手机版
