# OJO 精修参数（2026-12-02，project 37dda632，方法 2 截图+现状喂回）

> 来源：OJO Prototyping Team（Master × Gemini 3.1 Pro Preview）。用户要求：只给参数、不出原型。本次消耗 89 credits。落地时以本文件数值为准，个别与纸感冲突处由我方微调（见每节末「落地取舍」）。

## A. 封面
**A-1 竖向节奏**（以封面色块高度 H 为基准，H=580px 时）：顶部留白 7%（41px）；EDITION 2.5%（15px）；EDITION→标题 2.5%；主标题双行 15%（87px，行高 1.28）；标题→副标题 2%；副标题双行 7%（行高 1.6）；副标题→插画 5%（29px，关键喘息）；插画带 32%（186px，现在太窄是洗淡根因）；插画→底部提示 4%；底部提示 3.5%；底部留白 6%。

**A-2 字号**
```css
.cover-edition{font-size:9.5px;letter-spacing:.28em;color:#8A7355;
  border-top:.75px solid rgba(138,115,85,.5);border-bottom:.75px solid rgba(138,115,85,.5);
  padding:3px 0;display:inline-block;text-transform:uppercase}
.cover-title{font-size:38px;font-weight:600;line-height:1.28;letter-spacing:-.01em;color:#1E1A16}
@media(max-width:430px){.cover-title{font-size:28px}}
.cover-subtitle{font-size:11.5px;line-height:1.65;letter-spacing:.06em;color:#6A5F52}
```

**A-3 插画带 mask**（当前羽化过宽 + 透明度降低，双重稀释）
```css
.illustration-band{mix-blend-mode:multiply;opacity:1;filter:contrast(1.18);
  -webkit-mask-image:
    linear-gradient(to right,transparent 0%,rgba(0,0,0,.55) 3%,#000 7%,#000 93%,rgba(0,0,0,.55) 97%,transparent 100%),
    linear-gradient(to bottom,transparent 0%,rgba(0,0,0,.60) 4%,#000 9%,#000 91%,rgba(0,0,0,.60) 96%,transparent 100%);
  -webkit-mask-composite:source-in;
  mask-image:/* 同右 */;mask-composite:intersect}
```
原则：透明→不透明过渡段 ≤ 带宽/高的 8%，中间平台 alpha 1.0。

**A-4 书脊凹槽 + 书口厚度**
```css
.cover-page{box-shadow:
  inset 9px 0 14px -5px rgba(18,10,4,.38),
  inset 2px 0 3px 0 rgba(18,10,4,.50),
  inset -1px 0 2px 0 rgba(255,248,238,.07),
  3px 0 0 0 rgba(232,222,207,.80),
  5px 0 0 0 rgba(220,210,195,.65),
  7px 0 0 0 rgba(208,198,183,.50),
  9px 0 8px 0 rgba(18,10,4,.10)}
.cover-page::before{content:'';position:absolute;top:4%;left:10px;width:1.5px;height:92%;
  background:linear-gradient(to bottom,transparent 0%,rgba(255,250,244,0) 8%,rgba(255,250,244,.22) 22%,
  rgba(255,250,244,.14) 50%,rgba(255,250,244,.22) 78%,rgba(255,250,244,0) 92%,transparent 100%)}
```

**A-5 顶侧自然光**（::after，screen 混合）
```css
.cover-page::after{content:'';position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(ellipse 85% 52% at 32% -4%,rgba(255,251,243,.26) 0%,rgba(255,251,243,.10) 38%,transparent 65%),
             radial-gradient(ellipse 50% 40% at 95% 100%,rgba(200,215,230,.06) 0%,transparent 60%);
  mix-blend-mode:screen;z-index:2}
```

## B. 纸感叠卡
**B-1 色阶**：页底 `#F8F3EC`（L95.7）→ 卡面 `#EAE0CC`（L90.2，差 5.5）→ 纸边1 `#DDD1BA`（L85.1）→ 纸边2 `#D0C3A8`（L80.6）。当前 #FAF7F2 vs #F3EFE7 只差 3%，肉眼难辨。
**B-2 纸边**：卡 `border-radius:6px`，阴影 `0 1px 3px rgba(24,16,6,.09), 0 4px 10px rgba(24,16,6,.07)`；`::before` 纸边1 `translate(4px,5px) rotate(.45deg)` + 1px `rgba(170,148,112,.40)` 描边 + `0 2px 5px/.10, 0 4px 10px/.07`；`::after` 纸边2 `translate(8px,9px) rotate(.95deg)` + 描边 `rgba(158,135,100,.35)`。手机 ≤430px：3/4px 与 6/7px。
**B-3 章节编号**：方案 A 圆形印章徽章 30×30，1.5px `#3D6E8A` 描边、透明底、Georgia 13px 400、钢蓝字；方案 B 右上 52px Georgia 700 `rgba(61,110,138,.07)` 水印字。两者可叠用。
**B-4 hover/focus/active**
```css
.card{transform:translateY(0);transition:transform 220ms cubic-bezier(.34,1.56,.64,1),box-shadow 220ms ease}
.card:hover{transform:translateY(-6px);box-shadow:0 2px 6px rgba(24,16,6,.11),0 10px 24px rgba(24,16,6,.10),0 18px 36px rgba(24,16,6,.07),0 0 0 1px rgba(61,110,138,.08)}
.card:focus-visible{transform:translateY(-4px);box-shadow:0 2px 6px rgba(24,16,6,.10),0 8px 20px rgba(24,16,6,.09),0 0 0 2.5px #3D6E8A;transition-duration:160ms}
.card:active{transform:translateY(-2px);transition-duration:80ms;ease-out}
```

## C. 电路画布（SVG + Canvas 波形）
**C-1 画布**：底 `#EDE8DB`；次格 8px `rgba(61,110,138,.07)` 0.5px；主格 40px `rgba(61,110,138,.16)` 0.75px；容器 `border:1px solid rgba(61,110,138,.22);border-radius:8px;box-shadow:inset 0 1px 3px rgba(24,16,6,.07),0 2px 8px rgba(24,16,6,.09)`。
**C-2 导线**：非活跃 1.8px `#9E9385`；活跃 2.8px `#3D6E8A`；高亮 3.2px `#2A5068`；警告 2.8px `#B44040`；一律 `round` 端点/拐角；电流粒子 `#C8643C`。
**C-3 元件符号**：线宽 2.0，描边 `#2C2825`，填充 `#EDE8DB`（盖住网格）；端点空心圆 r3.5 描边 `#3D6E8A` 1.5px；节点实心圆 r5 `#3D6E8A`；整体放大 1.35×。
**C-4 节点气泡**：底 `#FDFAF5`、1px `rgba(61,110,138,.45)`、radius 5、padding 3/9/3/7、11px 等宽、`0 2px 5px rgba(24,16,6,.12)` + `0 0 0 3px rgba(61,110,138,.06)`；下方 5px 三角尾巴；入场 110ms `cubic-bezier(.34,1.56,.64,1)` scale .8→1。
**C-5 示波器**：面板 `#1D2318`（深橄榄黑），主格 `rgba(80,160,90,.18)` 40px、次格 `.08` 8px，波形 `#3D8A6E` 2.0px + shadowBlur 4 `rgba(61,138,110,.35)`，刻度字 10px mono `rgba(140,200,150,.75)`，游标赤陶虚线 `rgba(200,100,60,.8)` 1px `[4,4]`，容器 radius 6 + `rgba(30,40,25,.6)` 描边。
**C-6 控件**：滑块轨道 4px `rgba(61,110,138,.16)` 内凹、thumb 16px 圆 `#F8F3EC` + 2px `#3D6E8A` 描边 + `0 1px 4px rgba(24,16,6,.22)`；分段控件 `inline-flex` padding 3、底 `rgba(61,110,138,.08)`、1px `.22` 边、radius 7，按钮 5/14 padding、12px mono、min-height 32、min-width 44；选中 `#3D6E8A` 底 + `#F8F3EC` 字 + `inset 0 1px 0 rgba(255,255,255,.10)`。

## 落地取舍（我方）
1. 插画 `filter` 只用 `contrast(1.15)`，不加 `saturate(.1)`——原插画是赤陶/灰蓝色调，去饱和会失去温度。
2. 卡面先按 `#EDE5D3`（介于 OJO 的 #EAE0CC 与原 #F3EFE7 之间）落地，避免整页发闷；不行再回 #EAE0CC。
3. 示波器深色面板照做，但只占波形条高度（约 90px），保持「纸上嵌了一台仪器」的对比。
