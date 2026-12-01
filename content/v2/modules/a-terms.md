---
id: a-terms
title: ATE 名词速查
question: DUT / SITE / OS / PGS / Bin / Yield 各指什么？
minutes: 10
status: pending
testRefs: []
codeRefs: []
sources:
  - 10_资料蒸馏/教学/老师讲义_芯片测试基础.md
  - 10_资料蒸馏/教学/测试原理与平台资源.md
  - 10_资料蒸馏/教学/作业延伸知识.md
  - 10_资料蒸馏/通信协议与测试基础/课件_数字测试机与模拟测试机异同.md
  - 10_资料蒸馏/T861工程/实战LDO测试与方案.md
  - 10_资料蒸馏/T861工程/测试板硬件连接.md
  - 10_资料蒸馏/TLV70233/测试限值对照.md
  - 10_资料蒸馏/平台/AccotestSTS8200.md
  - 10_资料蒸馏/平台/爱德万93K.md
  - 10_资料蒸馏/STS8200软件与PGS.md
  - 10_资料蒸馏/STS8200标准参考库/03_软件_04_PGSEditor使用说明.md
  - 10_资料蒸馏/S100与74LS138/课件_S100_74LS138补读_指令帮助上.md
  - 10_资料蒸馏/宏泰MS8000/MS8000_TestLimit重载全解析_50期2培训.md
  - 10_资料蒸馏/测试数据分析与MSA/数据分析_芯片测试数据分析指南_50期2.md
  - 30_学习与记忆/82_学习进度.md
  - 30_学习与记忆/每日总结_小八/2026-10-21_调试总结.md
  - src/data/v2/registry.json
---

> DUT被测件，SITE工位，OS通断，PGS配置，Bin分档，Yield良率。

## 为什么先分清对象、工位与接线

- `DUT` 指芯片本身，`SITE` 指测试工位，分清才能隔离单站故障
- `Loadboard` 与探针卡连机台与焊盘，触点磨损会引发假失效
- `Kelvin` 把 `Force` 与 `Sense` 分开，消掉线阻压降
- 漏查线阻与工位错位，会把超标供电或漏电片放出货到客户板

## 对象、工位与接口速查

| 术语 | 中文全称 | 一句话解释 | 在本站哪里遇到 |
|---|---|---|---|
| `DUT` | 被测器件（`Device Under Test`） | 正在接受电气测试的封装芯片或晶圆裸片（`Die`），测试链条的最终目标 | 测试链与规格判据（`a-chain`）、元器件与测试板接线（`a-parts`） |
| `SITE` | 测试工位（并测工位） | 独立承载并测试 `1` 颗 `DUT` 的插座与通道单元；`8200` 最多 `16` 工位、`93K` `64`、`S100` `256` | 用 C 读懂工位循环（`a-c`）、从 V50 原表复算良率（`b5-yield`） |
| `Kelvin` | 开尔文四线连接（`Force`/`Sense`） | `Force` 走大电流、`Sense` 高阻采压并在 `Socket` 脚端汇合，消引线压降；`8200` 增 `DGS`/`GUARD` | 元器件与测试板接线（`a-parts`）、仪表与源测模式（`a-meter`） |
| `Loadboard` / `Probe card` | 负载板（`DIB`/`DUT` 板）/ 探针卡 | `Loadboard` 在 `FT` 连机台与 `Socket`；`Probe card` 属 `CP` 耗材，经擦洗（`Scrub`）碰焊盘 | 测试链与规格判据（`a-chain`）、元器件与测试板接线（`a-parts`） |

## 为什么先选源、等建立再跑向量

- `PMU`/`PPMU` 管直流源测，`DPS` 专供电源大电流
- 切换继电器与电容充放电有延迟，不等 `Settling` 会采毛刺
- 数字脚多且切换快，靠 `Pattern` 并行遍历逻辑真值表
- 源测档位或建立不足流出，客户板会供电跌落或总线通信误码

## 源测资源、建立与向量速查

| 术语 | 中文全称 | 一句话解释 | 在本站哪里遇到 |
|---|---|---|---|
| `PMU` | 精密测量单元（`Precision Measurement Unit`） | 可编程高精度直流源测单元，支持 `FVMI`/`FIMV`；模拟机单脚复用或数字机矩阵切换（`S100` `±500 mA`） | 仪表与源测模式（`a-meter`）、从模拟机到数字机（`b4-s100-intro`） |
| `PPMU` | 每引脚精密测量单元（`Per-Pin PMU`） | 每根数字通道自带的直流单元（`S100` `128` 路、`±2 µA～±32 mA`），免矩阵切速快；与 `PMU` 互换性【待确认】 | 从模拟机到数字机（`b4-s100-intro`）、MS8000 硬件通路与资源互斥（`b4-ms8000-hw`） |
| `DPS` | 器件电源（`Device Power Supply`） | 专供芯片电源脚的大电流电压源，常见仅 `FVMI`（`S100` 单路 `0.7 A`、`Gang` `2.8 A`）；禁混入 `OS` 分组 | 测试链与规格判据（`a-chain`）、从模拟机到数字机（`b4-s100-intro`） |
| `Settling` | 建立时间 / 稳定等待 | 加激励或切继电器后等源、触点与电容稳定（如 `TQ2-5V` 吸合上限 `3 ms`、`OS` 等 `t_settling`） | 等待、边沿与触发（`a-timing`）、MSL 七段式（`a-msl`） |
| `Pattern` | 测试向量 / 功能图形 | 装入 `Pattern Memory` 的 `0/1/H/L/X` 激励期望表，经 `TimeSet` 配 `Driver` 与 `Compare` 逐拍比对 | 用 DIO 画 I²C / 1-Wire Pattern（`b3-8200-pattern`）、从模拟机到数字机（`b4-s100-intro`） |

## 为什么先测 OS 再用 PGS 与限值卡控

- `OS` 首测引脚对地二极管压降，开短路不拦后续全是假数据
- `PGS` 集中存参数、限值与分档，改规格不必重写测控代码
- `Test Limit` 依 `Min`/`Max` 保证值，禁拿 `Typ` 判限
- 限值预留 `Guard band` 保护带，防噪声与温漂放出边缘坏片

## 开短路、数据中心与判限速查

| 术语 | 中文全称 | 一句话解释 | 在本站哪里遇到 |
|---|---|---|---|
| `OS` | 开短路测试（`Open/Short`） | 灌流（如 `−200 µA`）测对地保护二极管压降（工程窗 `−0.9～−0.2 V`）；官方无规格【待确认】，首尾各测防带伤流出 | 七项测试项与物理意义（`b2-tests`）、T01 OS 与 T02/T03 静态量测（`b2-t861-os`） |
| `PGS` | 测试数据中心文件（`STS8200` 配置库） | 经 `PGSEditor` 编辑，管 `funcIndex`、`Param`、限值与 `Bin`；只改限值 `Update` 免重编，留空静默通过 | 软件、PGS 与工程入口（`b2-8200-pgs`）、源测闭环与结果回填（`b2-8200-loop`） |
| `Test Limit` | 测试限值 / 判限接口 | 判定合格的上下限边界，对应 `PGS` `Min`/`Max` 或 `MS8000` `mtsExec.Flow.TestLimit()`；区别于 `Typ` 与 `Clamp` | 测试链与规格判据（`a-chain`）、C++ 内存模型与 TestLimit 多工位（`b4-ms8000-limit`） |
| `Guard band` | 保护带（防噪或收紧裕量） | 在判定处留余量（如 `T05_LIMIT.CPP` `I_VIN + 0.01 A < I_OUT` 中 `0.01 A` 防噪）；通用量化收严公式【待确认】 | T04 UVLO 与 T05 限流（`b2-t861-uvlo`）、GRR 与 Correlation（`b5-grr`） |

## 为什么分档看 Bin、良率看 Yield、边界靠 Shmoo

- `Bin` 按好坏与失效类别分桶，但同 `Bin` 不直接证明根因
- `Yield` 按 `SITE` 与 `Bin` 拆解，能区分真不良与探针脏污
- `Shmoo` 二维扫参找工作窗，暴露电压与时序裕量不足
- `CP` 与 `FT` 未把稳流向客户板，会引起批次失配或偶发死机

## 分档、良率与边界诊断速查

| 术语 | 中文全称 | 一句话解释 | 在本站哪里遇到 |
|---|---|---|---|
| `Bin` | 分档桶号（软分档 `SWBin` / 硬分档 `HWBin`） | 按判限结果归类好坏品（如 `bin 1` 良品、`8200` `1~32767`、`V50` `BIN 5~10`）；`HWBin` 对应 `Handler` 物理料盒 | 软件、PGS 与工程入口（`b2-8200-pgs`）、从 V50 原表复算良率（`b5-yield`） |
| `Yield` | 良率（正确拼写非 `yeild`） | 合格品占总测数比例（`V50` `16,375/18,141 = 90.27%`）；单站掉（如 `Site 1` `82.06%`）先查接触 | 从 V50 原表复算良率（`b5-yield`）、GRR 与 Correlation（`b5-grr`） |
| `Shmoo` | 二维边界扫描图（`Shmoo Plot`） | 双自变量（如 `VDD × Frequency`）逐点扫描绘 `Pass/Fail` 窗口图；`S100` 开窗口选通扫 `STB` 易误判失真 | 异常点与 PAT（`b5-pat`）、等待、边沿与触发（`a-timing`） |
| `CP` / `FT` | 晶圆中测（`Chip Probing`）/ 成品终测（`Final Test`） | `CP` 用 `Prober`+`Probe card` 测裸片出 `Map` 图；`FT` 用 `Handler`+`Loadboard` 全检分 `Bin` 出货 | 测试链与规格判据（`a-chain`）、用 C 读懂工位循环（`a-c`） |
