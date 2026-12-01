# ATE 复习站 v2 · 结构注册表（施工契约）

> 用途：数据管线、前端路由、正文撰写、RAG 分片、FSRS 排程全部以本表为准。
> 表内 `id` 为永久键，改标题/调顺序都不许改 id。禁止出现「第N站」与 `station/:order`。

## 0 三层

`block`（5 个）→ `layer`：`chip`（芯片原理/通用测试方案，跨机台）｜`platform`（某台机的实现）→ `module`
每颗芯片严格三步：① 芯片原理 → ② 通用测试方案与测试项 → ③ 各机台实现。

## 1 块与模块

### b1 · 基础知识与专业名词

| id | 标题 | 一句话问题 | 旧站映射 |
|---|---|---|---|
| `a-chain` | 测试链与规格判据 | 怎么区分 DUT 异常与测试系统异常？判读数前要抄哪些条件、单位、上下限？ | 3, 7 |
| `a-parts` | 元器件与测试板接线 | 开漏端释放时哪条支路把引脚拉高？怎么从接口追到 DUT 引脚？ | 1 |
| `a-meter` | 仪表与源测模式 | 施加什么、读什么？量程与保护限值差在哪？ | 2, 11 |
| `a-timing` | 等待、边沿与触发 | 继电器刚切换就取样会读到什么？启动时间起止是哪两个边沿？ | 11 |
| `a-c` | 用 C 读懂工位循环 | 循环下标一变，结果写进哪个数组元素？ | 5 |
| `a-msl` | MSL 七段式 | 哪句建条件、哪句采样、哪句撤激励？顺序换了坏在哪？ | 6 |
| `a-debug` | 从异常读数定位故障 | 单工位异常怎样换位复测区分器件与工位？ | 12 |
| `a-terms` | ATE 名词速查 | DUT / SITE / OS / PGS / Bin / Yield 各指什么？ | 新 |

### b2 · 芯片 1：LDO（通用原理 + TLV70233）

**① 芯片原理 / ② 通用测试方案（chip 层）**

| id | layer | 标题 | 旧站映射 |
|---|---|---|---|
| `b2-principle` | chip | LDO 原理与 TLV70233 引脚（反馈环、电容、失效模式） | 8 |
| `b2-tests` | chip | 七项测试项与物理意义（跨机台通用） | 9 |

**③ 各机台实现 · 2A T861（4）**

| id | 标题 | 旧站映射 |
|---|---|---|
| `b2-t861-entry` | 从工程入口追到工位结果 | 23 |
| `b2-t861-os` | T01 OS 与 T02/T03 静态量测 | 9, 23 |
| `b2-t861-uvlo` | T04 UVLO 与 T05 限流 | 9 |
| `b2-t861-startup` | T06 启动计时与 T07 复盘 | 9, 10 |

**③ 各机台实现 · 2B STS8200（7）**

| id | 标题 | 旧站映射 |
|---|---|---|
| `b2-8200-pgs` | 软件、PGS 与工程入口 | 14, 25 |
| `b2-8200-channels` | 板卡、工位与通道 | 13 |
| `b2-8200-loop` | 源测闭环与结果回填 | 15, 26 |
| `b2-8200-cbit` | CBIT 继电器通路 | 13 |
| `b2-8200-migrate` | 七项迁移对照（T861→8200） | 9, 15 |
| `b2-8200-uvlo` | T04 四阈值与软扫/硬扫 | 9, 16 |
| `b2-8200-bringup` | 首轮实机排障（触发兜底、PGS 空值、工位） | 10, 16 |

### b3 · 芯片 2：GX100 & GX1831

**① 芯片原理与通信协议**

| id | 标题 | 旧站映射 |
|---|---|---|
| `b3-chip-structure` | GX100 内部结构与测温原理 | 17 |
| `b3-chip-i2c` | GX100 引脚、地址与 I²C 帧 | 17, 20 |
| `b3-chip-1wire` | GX1831 与 1-Wire 单总线 | 21 |
| `b3-chip-open-drain` | 开漏、上拉与总线电气 | 1, 20, 21 |

**② 通用测试方案与测试项**

| id | 标题 | 旧站映射 |
|---|---|---|
| `b3-plan-bgs` | 成测方案：电流与温度测什么 | 18 |
| `b3-plan-addr` | 变地址与 T02 电流 | 18 |
| `b3-plan-temp` | 温度换算与温差判定 | 18 |

**③ 各机台实现 · 3A STS8200**

| id | 标题 | 旧站映射 |
|---|---|---|
| `b3-8200-pattern` | 用 DIO 画 I²C / 1-Wire Pattern | 20, 21 |
| `b3-8200-bgs-code` | BGS 框架与测试代码 | 18 |
| `b3-8200-board` | 1SITE 原理图与测试板交付 | 19 |

### b4 · 芯片 3：74LS138

**① 芯片原理**

| id | 标题 | 旧站映射 |
|---|---|---|
| `b4-chip-truth` | 74LS138 真值表与引脚 | 22 |
| `b4-chip-dcac` | DC/AC 特性与功能向量 | 22, 29 |

**② 通用测试方案与测试项**

| id | 标题 | 旧站映射 |
|---|---|---|
| `b4-plan-vectors` | 功能向量与 DC 判据的通用做法 | 22 |

**③ 各机台实现**

| id | 标题 | 旧站映射 |
|---|---|---|
| `b4-s100-intro` | 从模拟机到数字机（Logic / PE / TimeSet / Pattern） | 22 |
| `b4-s100-projects` | 五套 1SITE 工程对照 | 22 |
| `b4-ms8000-hw` | MS8000 硬件通路与资源互斥 | 28 |
| `b4-ms8000-limit` | C++ 内存模型与 TestLimit 多工位 | 27 |

### b5 · 量产数据分析实战

| id | 标题 | 旧站映射 |
|---|---|---|
| `b5-yield` | 从 V50 原表复算良率 | 30 |
| `b5-grr` | GRR 与 Correlation | 30 |
| `b5-pat` | 异常点与 PAT | 30 |
| `b5-cpk` | Cpk 与规格限 | 30 |

## 2 模块数据模型（每模块一个 JSON）

```jsonc
{
  "id": "b2-8200-uvlo",
  "blockId": "b2",
  "layer": "platform",          // chip | platform
  "platform": "STS8200",        // chip 层为 null
  "title": "T04 四阈值与软扫/硬扫",
  "question": "200 点 AWG 斜坡和 36 点软扫等价吗？TRIG_RESULT 怎么反查电压？",
  "minutes": 4,
  "status": "verified",         // verified | pending
  "blocks": [ /* 见下 */ ],
  "testRefs": ["t-uvlo"],
  "codeRefs": ["c-8200-awg-ramp"],
  "sourceRefs": [{"path": "...", "locator": "P20-P21"}]
}
```

积木（只允许这 6 种，其它一律拒绝）：

| type | 字段 | 规则 |
|---|---|---|
| `takeaway` | `text`（≤40 字）、`tone`：core/pitfall/pending | 每模块第一块 |
| `text` | `text` | **≤3 行**，超过必须拆表或拆列表 |
| `table` | `caption`、`columns[{key,label}]`、`rows[{cells,status?}]` | 条件/量值/意义分列 |
| `list` | `ordered`、`items[]`（≤6，每项 ≤1 行） | 步骤或要点 |
| `badges` | `items[{label,value,kind}]`，kind：val/pin/api/flag/status | 数值/引脚/API/标志位 |
| `lab` | `labId`、`preset`、`caption` | 7 个交互电路，内嵌在正文里 |

## 3 七个 lab（内嵌，不建独立章节）

| labId | 名称 | 内嵌模块 |
|---|---|---|
| `lab-open-drain` | 开漏 vs 推挽 | `b3-chip-open-drain`、`a-parts` |
| `lab-kelvin` | 二线 vs 四线 Kelvin | `a-meter` |
| `lab-ldo-dropout` | LDO 压差 / UVLO 迟滞 | `b2-principle`、`b2-8200-uvlo` |
| `lab-i2c` | I²C 时序与 ACK | `b3-chip-i2c` |
| `lab-1wire` | 1-Wire 单总线（GX1831） | `b3-chip-1wire` |
| `lab-vi-quadrant` | VI 源四象限（OS 物理模型） | `b2-tests`、`b2-t861-os` |
| `lab-cbit` | CBIT 继电器通路 | `b2-8200-cbit`、`b4-ms8000-hw` |

## 4 横向入口

`/platforms`（T861/8200/S100/MS8000）、`/chips`、`/tests`、`/code`、`/conflicts`、`/review`、`/tutor`、`/terms`。
路由：`/learn/b2`、`/modules/b2-8200-uvlo`、`/tests/t-uvlo`、`/code/c-8200-awg-ramp`。

## 5 硬性验收

1. 全站 grep 不允许出现 `第[0-9]+站`、`station`；
2. 渲染层校验：任何 `text` 块 ≤3 行、`list` ≤6 项、`table` 列 ≤5；
3. 手机 390×844 与桌面 1440×900 截图各 ≥8 张，逐张人工审图；
4. `raw/` 与 `work/ate-kb-full/` 绝不上传。
