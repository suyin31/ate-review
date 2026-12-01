---
id: b4-s100-projects
title: 五套 1SITE 工程对照
question: 同一颗 74LS138 在五套 1SITE 工程里怎样分工、有哪些差异与复用关系？
minutes: 10
status: pending
testRefs: []
codeRefs: []
sources:
  - 10_资料蒸馏/S100与74LS138/S100_项目一_74LS138五套1SITE工程对照.md
  - 10_资料蒸馏/S100与74LS138/S100_项目一_工程证据_待确认.md
  - src/data/stations.json
---

> 五套共用 11 项主体，差异在文件分工、OS 测法、VOL 负载及分 Bin。

## 为什么先查 .prj 入口再对照五类源码

- 工程分 `.prj`/`.prg`/`.sd`/`.hed`/`.tim` 五类文件
- `.prj` 锁入口、向量、列序与时序，防找错版本
- 五套均设 `TEST_DIE=1`、`200Mhz`、`OVERWRITE=OFF`
- 引脚表略 `GND` 编 `1~14`，`VCC` 从 `1001` 接 `DPS1`
- `多种 OS` 用 `Big5`，其余四套根 `.prg` 用 `UTF-8`
- `Source/` 副本、`HISTORY` 与实跑机台均【待确认】

## 五套工程入口、版本标示与通道分工对照

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| `XH`：`SN74LS138_XH.prj` 绑同名 `.prg`、`pattern1~3.SD`、`.hed`/`.tim` | `@@START_UP_TABLE` 与 `@@HISTORY`（`SN74LS138_XH_v01`、`2026/11/12`、`S100_2C`） | `SYSTEM_CLK=200Mhz`、`OVERWRITE=OFF` 一致；`S100_2C` 与目标 `7D` 机型【待确认】 | 错把 `2C` 当 `7D` 机台配置，导致通道映射或编译报错 |
| `多种 OS`：`.prj` 绑 `Big5` 编码 `.prg`、`SN74LS138_S100_FT_1SITE.SD`、`SN74LS138_OS.SD` | `@@HISTORY`（`V0`、`2024/12/26`、`S100_7D`）及 `Source/` 时间前缀 `.PRG` | 主 `.prg` 与 `Source/` 副本字节不同；含 `?` 号残缺注释 | 用 `UTF-8` 乱码或误编译 `Source/` 旧副本，实测逻辑跑偏 |
| `HGW`：`.prj` 绑 `..._HGW.prg` 与 `ACTIVELOAD`/`FUNTION`/`RESISTORLOAD`/`VOL` 四 `.SD` | `@@HISTORY`（`..._HGW_V0`、`2026/11/12`、`S100_2C`）与 `Source/` 副本 | 四套 `.SD` 按项独立；`2C` 字段与实际 `datalog` 版本【待确认】 | 漏编或错绑四套 `.SD` 之一，对应测试项无法执行 |
| `SCL`：`.prj` 绑 `..._SCL.prg`、`OS.SD`、`FUNC.SD`、`jioupinceshi.SD` | `@@HISTORY`（`V0`、`2026/11/22`、`S100_7D`）与 `Source/` 副本 | `DATE` 晚于交付日 `2026/11/18`；`jioupinceshi.SD` 在主 `.prg` 被注释【待确认】 | 仅凭 `DATE` 误选基准或误以为注释向量已实测 |
| `ZYX`：`.prj` 绑 `..._ZYX.prg`、`VOL_TEST.SD`、`FUNCTION_TEST.SD`、`OPEN_SHORT_PATTERN.SD` | `@@HISTORY`（`V0`、`2026/11/12`、`S100_7D`）与 `@@PIN_DEFINE_TABLE` | 信号脚映 `1~14`、`VCC` 映 `1001` 至 `LOGIC_DPS1`；`DATALOG_DIR` 固定 `D:\S100_DATA` | 器件脚号与通道号混淆（如 `Y7` 错位），激励打错引脚 |

## 为什么以 @@BOOKING 为准而非看 @@PLAN 顺序

- `@@START_UP` 上电并加载 `UNIT.TXT` 管单位
- `@@PLAN` 项首重闭 `USER`/`PE`/`PMU` 继电器
- `.prg` 定义顺序与 `Bin` 号均不代表预约顺序
- 五套共排 `11` 项：先 `OS` 驱动，后漏电功能
- `BIN_MAP` 设良品 `1`，失效从 `4` 起映射物理盒
- 预约被注释不执行，重复 `Bin` 会合并失效

## 五套 @@BOOKING 预约、Pattern OS 位置与分 Bin 对照

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 共有 `11` 项基线：`@@START_UP` 开 `IO_SET_DUT_BOARD_POWER`，按序排 `OS_IO`→`OS_POWER`→`VIK`→`VOH`→`VOL`→`Iin*`→`IOS`→`ICC`→`FUNCTION` | `GO_THROUGH=ON`、`SITE_SEQUENCE=OFF` 与各 `REJECT_BIN` | 首尾贯通“连通→低电驱动→高电漏电功耗→真值表”，坏片遇 `OVERWRITE=OFF` 即跳出 | 漏重置继电器致残态串扰，或调乱顺序让大电流打伤漏电 |
| `XH`（`13` 项）：`Pattern OS` 写在 `.prg` 前部，但 `@@BOOKING` 排在 `FUNCTION_TEST` 后 | `ICC=13`、`FUNCTION=14`，两个 `Pattern OS` 的 `REJECT_BIN` | 电阻与主动负载均分入 `Bin 4`；前序判废时不重跑后置项 | 误按 `.prg` 文本先后读结果，或 `Bin 4` 混叠两种负载失效 |
| `多种 OS`（`12` 项）：主动负载 `OS` 紧跟 `OS_IO_TEST`，电阻负载 `OS` 在 `@@BOOKING` 被注释 | `ACTIVELOAD=4`、`ICC=13`、`FUNCTION=13` | 仅 `12` 项生效；`ICC` 与 `FUNCTION` 同占 `Bin 13` 区分【待确认】 | 误以为电阻负载已上机实测，且 `Bin 13` 混叠功耗与功能不良 |
| `HGW`（`13` 项）：`FUNCTION_TEST` 后依次排电阻负载与主动负载 `Pattern OS` | `ICC=13`、`FUNCTION=14`、`RESISTORLOAD=15`、`ACTIVELOAD=16` | 四类失效 `Bin` 号独立拆开；实机 `datalog` 覆盖【待确认】 | 前序 `OVERWRITE=OFF` 截停后未查日志，误判后置项未覆盖 |
| `SCL`（`13` 项）：`FUNCTION_TEST` 后先排电阻负载 `OS`，再排主动负载 `OS` | `ICC=13`、`FUNCTION=14`、`RESISTORLOAD=16`、`ACTIVELOAD=15` | 先跑 `Bin 16` 后跑 `Bin 15`，证明预约顺序独立于 `Bin` 编号大小 | 按 `Bin` 大小倒推执行顺序，排查失效拦截点时定位错误 |
| `ZYX`（`13` 项）：`FUNCTION_TEST` 后排电阻负载与主动负载 `Pattern OS` | `ICC=13`、`FUNCTION=14`、`RESISTORLOAD=15`、`ACTIVELOAD=16` | 与 `HGW` 分 `Bin` 体系一致，可作单站静态流程基线对照 | 硬件 `Bin` 映射未同步配置时，坏片落错分选机物理料盒 |

## 为什么 I/O OS 分奇偶钳位且 VCC 须单独测

- `OS` 测引脚保护二极管，排除压弯虚焊连锡
- 整组同压测不出邻脚沾连，会致测试逃逸
- 奇偶轮流钳 `0 V` 互测可逼出组间短接
- `FIMV` 选 `I5`（`512 µA`），`±3 V` 钳位【待确认】
- 每 `8` 脚共用 `1` 个 `PMU`，先加激励等稳再测
- `VCC` 走 `DPS` 须单测，混入 `OS` 组会报错

## 五套 OS_IO_TEST 与 OS_POWER_TEST 实现对照

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| `XH`：一组 `LOGIC_PPMU_FV` 钳 `0.0V`，另一组 `LOGIC_PPMU_FI_MV_SHORT_PIN` 加 `-200UA` 后互换（整组块注释） | 被测组对地保护二极管负向压降 | 窗口 `-0.9~-0.2V`；手册无 `OS` 限值【待确认】 | 删掉互换只留整组同测时，邻脚粘连坏片直接逃逸入库 |
| `多种 OS`：整组负向/正向（`200UA`）、奇偶钳位轮测及 `SELECT`/`EN`/`OUT` 分组均在生效语句中 | 多分组正负向二极管压降 | 整组正向例判 `0.2~0.9V`；多方法同项并跑校验 | 同一计划内不同分支口径混跑，汇总日志易混淆分组判据 |
| `HGW`：先跑整组负向（`-200UA`），再跑奇偶钳 `0 V` 互换；整组正向已注释 | 负向保护二极管压降 | 窗口 `-0.9~-0.2V`；正向分支当前未启用 | 误解注正向分支后未配对等限值，引发假失效 |
| `SCL`：整组 `FI_MV_SHORT_PIN` 与拆分 `PPMU_FI→MV`（`-250UA`）；奇偶段 `-200UA` 且未钳对组 `0 V` | 各组对地保护二极管压降 | 整组字面 `-0.9~-0.2V`（注释写 `-1.2V`）；奇偶 `-1.2~-0.2V`【待确认】 | 未钳对组 `0 V` 时邻脚短接电位同浮，可能漏检组间连锡 |
| `ZYX`：偶组钳 `0 V` 测奇组 `-200uA`，互换后统一断开 `PPMU`/`PE`/`DPS` 输出继电器 | 奇偶两组负向压降 | 窗口 `-0.9~-0.2V`；测毕断开三类输出继电器 | 测完未断继电器，残余电位串入后项造成误判 |
| `OS_POWER_TEST`（`ZYX` 实例）：信号脚钳 `0 V`，`LOGIC_FORCE_DPS(VCC, 1.0V, 100uA, I3, WAIT=1MS)`（`0→1.0→0 V`） | `LOGIC_DPS_MV` 读 `VCC` 压降 | 窗口 `0.2~0.9V`（不可套 `I/O` 负压窗）；手册无限值【待确认】 | `VCC` 混入 `OS_PINS` 报资源冲突，或错套负压窗全判废 |

## 为什么增加 Pattern OS 且下电必须清零

- `PMU` 串行慢，`Pattern OS` 用 `Z` 码并行更快
- 电阻负载串 `RS_7.81K`，主动负载靠 `VTT` 拉流
- 主动负载 `400 µA` 比 `200 µA` 稳，常单边设流
- 下电须把驱动与比较归 `0`，防污染漏电
- 五套对 `.SD` 的复用与归并方式各自不同

## 五套 Pattern OS 负载参数、向量复用与复位对照

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| `XH`：电阻负载与主动负载 `@@PLAN` 均复用 `pattern2.SD` 的 `START/STOP` | `Pattern` 比较输出状态 | 两项失败均分入 `Bin 4`；具体负载参数回查源码【待确认】 | 改写 `pattern2.SD` 时同时影响两种负载向量 |
| `多种 OS`：共用 `SN74LS138_OS.SD`；主动负载对 `ALLIO_PINS` 设 `400uA, 400uA`；电阻负载（`RS_7.81K`）预约已注释 | 主动负载下各脚开短路状态 | 比较电平 `-0.2/-1.2 V`；电阻负载是否专版运行【待确认】 | 忽视 `@@BOOKING` 注释状态而误报电阻负载已覆测 |
| `HGW`：拆为 `..._RESISTORLOAD.SD`（`-2V, RS_7.81K`）与 `..._ACTIVELOAD.SD`（`200UA, 200UA`） | 各自独立向量的比较结果 | 分别落入 `Bin 15` 与 `Bin 16`；`200UA` 负载偏小易波动 | 负载电流偏小时调试稳定性变差，出现边缘误判 |
| `SCL`：在 `OS_IO_TEST` 主体中内嵌调用 `OS.SD` 主动/电阻负载，末尾再约两项（`jioupinceshi.SD` 已注释） | 嵌套与后置两处 `Pattern` 结果 | 后置分别分 `Bin 16`/`Bin 15`；两处重叠预期【待确认】 | 前段内嵌未清零或已判废，影响后置项判定独立性 |
| `ZYX`：共用 `OPEN_SHORT_PATTERN.SD`；电阻负载 `-2V, RS_7.81K`；主动负载 `0.0uA, 400uA`，测毕置零恢复 `NORMAL` | `VTT=-2.0 V` 下比较输出 | 比较 `-0.2/-1.2 V` 判 Pass；测毕驱动与比较电平归 `0` | 下电不清零且未恢复 `NORMAL`，残态污染后项漏电 |

## 为什么 VOL 分 PPMU 与 Pattern 两种测法

- `VOL` 测 `4.75 V` 灌 `8 mA` 时的低电平，防片选拉不低
- `FIMV` 约 `±3 V` 钳位，不用于测 `VOH`/`VOL`
- `多种 OS` 用 `PPMU` 逐脚测，另四套挂负载跑向量
- `.SD` 管真值比对，`PLAN` 负载定是否测 `VOL`
- `.hed` 前六列 `G1~A`，后八列对应 `Y0~Y7`
- `多种 OS` 八路 `LOG_ALIAS` 全写 `VOL_Y0`【待确认】

## 五套 VOL_TEST 测法与 FUNCTION_TEST 向量时序对照

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| `多种 OS` `VOL`：`VCC=4.75 V`，逐选 `Y0~Y7` 调 `LOGIC_PPMU_FI_MV_SHORT_PIN(Yn, 8MA, I7)` | 八路输出脚低电平实际电压 | 判 `0~0.5V`；八处 `LOG_ALIAS` 均写 `VOL_Y0`，导出区分【待确认】 | `CSV` 导出列名撞车，无法定位具体哪一路输出超标 |
| `XH` / `HGW` / `SCL` `VOL`：分别跑 `pattern3`、`..._VOL`（`OUT_PINS` 主动负载）、`FUNC:FUNC_START/STOP`（主动负载） | 带载向量在 `STB_RS` 沿的比对结果 | 带载低电平满足门限判 `L`；各套负载设定差异【待确认】 | 漏挂主动负载变成空载向量，放行重载 `VOL` 漂高坏片 |
| `ZYX` `VOL`：`VCC=4.75 V`，`ALLIO_PINS` 配比较 `2.7V, 0.5V` 与主动负载 `16mA, 0mA` 跑 `VOL_TEST.SD` | `RUN_PATTERN(..., LOG_ALIAS=VOL_TEST)` | 带载比对为 `L`，测毕负载归零恢复 `NORMAL`；`16mA` 非通用规格 | 负载未清零或误把 `16mA` 当统一限值，导致过杀或污染 |
| `ZYX` `FUNCTION`：`.tim` 设 `PERIOD=10000T`、`DRV_RS=0T`、`DRV_FL=1900T`、`STB_RS=1000T` 跑 `FUNCTION_TEST.SD` | 采 `Y0~Y7` 匹配如 `100000LHHHHHHH` | 使能 `100`、`CBA=000` 时 `Y0=L` 其余 `H`；`100111HHHHHHHL` 对应 `Y7=L` | `.hed` 列序错位或采样时刻不当，译码错拍芯片流入产线 |

## 为什么关注共有 DC 项分工与量程 Warning

- 五套共有 `VIK`/`VOH`/`Iin*`/`IOS`/`ICC`
- `Iin`/`IinH`/`IinL` 独立成项，条件不可合并
- 单针限 `250~300 mA`，`DPS` 勿超 `200 mA`
- `VIK` 后残态扰 `PPMU` 漏流，改 `PMU` 可恢复
- `Pass` 与 `Warning` 可并存，`<10%` 满量程告警
- 师生归属、实机与 `datalog` 对应均【待确认】

## 共有 DC 项资源分工、限值与工程待确认项对照

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| `VIK_TEST`：`VCC=4.75 V`，`LOGIC_PPMU_FI_MV_SHORT_PIN` 对 `INPUT_PINS` 拉 `-18mA`、选 `I8`（`32mA`） | 输入肖特基钳位二极管压降 | 窗口 `0~-1.5V`；`±3 V` 硬件钳位不开放设置【待确认】 | 钳位失效放行负向振铃，且加流残态易干扰后项漏流 |
| `VOH_TEST`：`VCC=4.75 V`，输出置高后抽 `0.4mA` 稳定读压 | `Y0~Y7` 输出高电平电压 | 须 `≥2.7V`；不可直接套 `FIMV` 复合指令 | 误用 `FIMV` 压降判错，或高电平塌陷致后级误判低电平 |
| `Iin` / `IinH` / `IinL`：三项各自建 `@@PLAN` 测输入电流（`ZYX` 分 `Bin 9~11`） | 微安至百微安级输入漏电 | 须逐项核 `LOG` 名与限值；`VIK` 干扰机制【待确认】 | 混用条件或错选毫安档位，漏电失真致坏片逃逸 |
| `IOS_TEST` / `ICC_TEST`：`IOS` 用 `LOGIC_PMU_FV_MI_PIN` 逐测 `Y0~Y7`；`ICC` 用 `LOGIC_DPS_MI` 测 `VCC` | 短路输出电流与 `VCC` 供电电流 | `DPS` 用 `I5` 测 `2 mA` 仅占 `8%`（`<10%`）报 `Warning` 仍判 Pass | 忽视量程告警降低分辨力，或超 `200 mA` 烧毁探针焊盘 |
| 工程证据缺口：交叉核对根 `.prj`/`.prg`、`Source/*.PRG`、`HISTORY` 与上机 `datalog` | 静态源码流程与真实运行记录 | 五套归属基准、实机型号、`SCL` 窗口与 `多种 OS` 别名均【待确认】 | 未核同版 `datalog` 直接套用源码参数，量产发生错漏测 |
