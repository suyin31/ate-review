# v3 实施记录

## K1 · Apple 设计系统 + 外壳
- `src/styles/tokens.css`：颜色/字体/圆角/阴影/动效全量换成 Apple（`--bg #FFFFFF`、`--bg-2 #F5F5F7`、`--ink #1D1D1F`、`--ink-2 #6E6E73`、`--line rgba(0,0,0,.07)`、`--primary #0071E3`、`--ok/--warn/--danger`；`--font-ui` 用 -apple-system 栈，新增 `--font-book` 宋体栈；正文 17px/1.47；`--shadow-card` 置 none）。
- `src/v2/components/cards.css`：删掉全部 OJO 纸感（`--oj-*`、纸边伪元素），改 1px 细边白卡 + 18px 圆角。
- `src/v2/styles.css`：按钮统一胶囊，表格 Apple 化（表头 12px 灰、行间 1px、去 sticky 首列底色）。
- `src/v2/AppShell.tsx`：桌面 48px 白 + blur 顶栏；手机底部 tab 栏；`/learn/*`、`/modules/*` 下不再渲染全局顶栏（避免双导航）。
- `src/v2/pages/Home.tsx`：列表模式改 Apple 列表；`BookStage` 分支保留。
- `index.html`：theme-color `#FFFFFF`、title「ATE 复习台 · 芯片测试工程复习」、description 去机构名。

## K2 · 3D 实体书开场
- `src/v2/book/BookStage.tsx` 重写：合上状态是 `preserve-3d` 五面盒体（封面/封底/下切口/书口/书脊），厚度 22px（手机 16px），封面板比内页大 2.5px 形成壳唇，下切口与书口用 `repeating-linear-gradient` 画纸页纹理。
- `src/v2/book/book.css`：深炭灰桌面 `#141518` + 径向微光 + 四角压暗 + 1.8% 噪点；`perspective 1300px`、`rotateX(22deg)`（手机 20°）、`perspective-origin 50% 42%`，上窄下宽 ≈0.88；书高 `clamp(400px,58vh,560px)`、居中 50%、底边约 74%。
- 翻开用 `react-pageflip`：桌面双页 420×580、手机单页、`flippingTime 780`、`maxShadowOpacity .45`。
- 内页：纸色 `#F7F5EF`、页边距 42px、装订阴影、页脚页码；封二目录 5 章（`src/v2/book/chapters.ts` 按 blockId 提供导语/关键词/节数）；章节页 `CHAPTER 0X` + 宋体标题 + 导语 + 节数时长 + 3 个关键词 + 深墨胶囊「开始学习 →」；封底一句话。
- 推进：`pushIn()` 克隆书页 → fixed 层等比放大到铺满（520ms）→ 70% 时导航 → 纸色覆盖层挂 body、260ms 淡出后自移除。
- `src/v2/components/PageTurn.tsx` 未重做（列表模式进章节的纸页过场仍是旧版），属下一轮。

## K3 · 交互电路
- `src/v2/components/labs/OpenDrainLab.tsx` 整文件重写：SVG `viewBox 0 0 480 340` 只走直角导线；标签用 HTML 绝对定位层、每个带 `data-lab-label`；三段读数（VOH/τ/tr）、PASS/FAIL、推挽·开漏分段、0/1/方波、Rp 1–47kΩ、Cb 10–500pF、波形 rAF 重绘、VIH/VOL 虚线在画布外标注。
- `LabKit.tsx`、`labs.css`：旧的 OJO 纸色/印章蓝全部换 token，其余 6 个旧 lab 只做适配未重画。

## 验收（线上实拍，`scripts/shoot_v3_sample.py`）
10 项断言全过：桌面/手机均无横向溢出；电路 10 个标签零重叠；模块页无横向溢出；console error 0、page error 0。

## 已知遗留
1. 第 1 章正文仍是旧稿（agy 两次在 250–290s 被掐断未落盘）。
2. VOUT 气泡显示的是动画瞬时值，偶尔与波形平台不等（相位未对齐）。
3. 手机滚动时电路顶部会被粘性顶栏压住一部分（视觉层面，可加 scroll-margin-top）。
4. 其余 4 章、其余 6 个 lab 只做了 token 适配。
