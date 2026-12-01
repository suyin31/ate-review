# OJO 设计规范（2026-12-01，project 37dda632）

> 来源：OJO Prototyping Team（Master × Gemini 3.1 Pro），用户账号 2729，仅方案未生成原型。落地时以本文件为准。

## 一、层级与首页
- 首页顺序：搜索框（顶部居中、即时过滤）→ 接着刷卡（大按钮）→ 今日到期卡（横向滚动）→ 五大块卡片（桌面 2 列 / 手机 1 列，点击触发章节过场）。
- 芯片章节固定三步导航：**原理 → 通用测试方案 → 各机台实现**，以步骤指示条 + Tab 呈现，顺序不可跳。

## 二、开场：精装书（总 0.75s）
分层（后→前）：L0 桌面 `#2E2A26`（噪点 opacity .06）→ L1 接触阴影 → L2 书体 → L3 书脊（28–32px，`rotateY(-90deg)`）→ L4 封面（顶侧 radial 高光）→ L5 顶侧自然光。

```css
.book-static{box-shadow:0 2px 4px rgba(0,0,0,.35),0 8px 20px rgba(0,0,0,.28),
  0 20px 60px rgba(0,0,0,.20),0 40px 80px rgba(0,0,0,.12);}
.cover-highlight{background:radial-gradient(ellipse 70% 50% at 30% 10%,rgba(255,248,236,.18),transparent 70%);}
.spine{background:linear-gradient(to right,#1a1714,#3a342e 60%,#2a2520);}
```

时间轴：
| 阶段 | 区间 | 动作 | 缓动 |
|---|---|---|---|
| P1 拾起 | 0–0.12s | 书体 `translateY(-8px)`，阴影扩散 | ease-out |
| P2 封面离开 | 0.12–0.55s | 封面绕书脊 `rotateY 0→-170deg`，分段弯曲 | cubic-bezier(.42,0,.18,1) |
| P3 书页铺展 | 0.45–0.75s | 内页 `scaleX(.6→1)` + `opacity 0→1` | cubic-bezier(.34,1.56,.64,1) |
| P4 落定 | 0.70–0.75s | `translateY(-8px→0)`，阴影收紧 | ease-in |

软翻页（P2 内）：封面拆 3 段——
- 近端（书脊 1/3）`rotateY 0→-55deg`，延迟 0
- 中段 `0→-110deg`，延迟 40ms
- 远端（书口 1/3）`0→-165deg`，延迟 90ms

折痕高光带：中/远交界 6–10px 白色渐变，opacity 0→.45→0，峰值在 `rotateY≈-90deg`。
curl 阴影：近端背面 `rgba(30,20,10,.30)`，opacity 0→.30。

结束态：桌面渐变到 `#FAF7F2`，书体 `display:none`，主界面 `opacity 0→1` 0.25s。
跳过：点击任意处立即到结束态，`sessionStorage.bookOpened=true`。

## 三、章节过场（500ms）
| 参数 | 值 |
|---|---|
| 总时长 | 500ms（点击中断 ≤16ms 跳终态） |
| reduced-motion | `opacity 0→1` 150ms 淡入 |
| 纸色 | `#F5F0E8` |
| 章节名 | 宋体 `clamp(1.5rem,4vw,2.2rem)`，钢蓝 `#3D6E8A` |
| 尺寸 | 100vw × 100dvh |

分段：入场 0–200ms `translateX(100%)→0`（`cubic-bezier(.25,.1,.25,1)`）；停驻 200–320ms 章节名淡显（ease-out 80ms）；翻过 320–500ms 整页绕左轴 `rotateY 0→-90deg`（`cubic-bezier(.55,0,1,.45)`）。翻过阶段拆左右两半，右半延迟 30ms 多转 15deg。

## 四、排版
色彩：`--color-paper #FAF7F2`、`--color-paper-card #F3EFE7`、`--color-ink #2C2825`、`--color-ink-muted #7A6F65`、`--color-stamp #3D6E8A`、`--color-stamp-light #EBF3F8`、`--color-stamp-dark #2A5068`、`--color-wire-active #E8A020`、`--color-wire-inactive #B0A898`、`--color-danger #B44040`。

字号：h1 `clamp(1.75rem,4vw,2.25rem)` 宋体 600；h2 `clamp(1.25rem,3vw,1.5rem)` 500；h3 `1.125rem` 500；结论句 `1rem/1.75`；正文 `0.9375rem/1.7`；胶囊 `0.8125rem` letter-spacing .04em tabular-nums；等宽 `0.875rem`。

结论句：`border-left:3px solid stamp; padding:.5rem 0 .5rem 1rem; background:stamp-light; radius:0 6px 6px 0`。
参数表：表头底 `paper-card`、下边 1.5px stamp、单元格 `8px 12px`、偶行 `rgba(61,110,138,.04)`、数字右对齐 tabular-nums、手机横向滚动 min-width 480。
短列表：项 `6px 0`、虚线分隔、钢蓝 4×4 方块前缀、手机行高 1.9。
胶囊：底 `stamp-light`、字 `stamp-dark`、radius 4、padding `2px 8px`、monospace、gap 6–8。

间距：base 8；xs4 sm8 md16 lg24 xl40；页面左右 `clamp(16px,5vw,48px)`；正文最大宽 **680px**。
阴影：`--shadow-card:0 1px 3px rgba(30,20,10,.08),0 4px 12px rgba(30,20,10,.06)`；hover 加大；200ms。

## 五、交互电路
画布 `max-width:640px; aspect-ratio:16/9`；手机最小高 200px；底 `paper-card` + 4% 网格；边框 `1px solid rgba(61,110,138,.2)`、radius 8。导线活跃 2.5px / 非活跃 1.5px。
粒子：直径 5–6px、色 `wire-active`、沿导线每 24px 一颗、速度 60→120px/s 随电流、linear、`prefers-reduced-motion` 改静态箭头。
节点气泡：点节点圆圈（直径 10px）出气泡，`「节点名：±X.XXV」`，100ms scale(.8→1)+fade。
波形条：底部 32px，Canvas 2D 每帧重绘，线 1.5px，空闲 10fps。
七图控件：C1 开漏/推挽切换；C2 线阻滑块看 ΔV；C3 VIN 滑块 2–6V 高亮压差与 UVLO；C4 单步 bit；C5 播放/暂停全流程；C6 拖动工作点跨象限；C7 点触点看闭合通路与电阻。

## 六、动效速查
hover 阴影 200ms ease；胶囊 hover 150ms；气泡 100/200ms；波形切换 300ms；表格行高亮 180ms；侧栏 280ms；锚点滚动 400ms。
