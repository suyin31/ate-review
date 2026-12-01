---
id: b2-t861-entry
title: 从工程入口追到工位结果
question: 在 T861 工程里，如何从工程入口与测试流程一路追到某工位某个测试项的结果？
minutes: 10
status: pending
testRefs: []
codeRefs: []
sources:
  - 10_资料蒸馏/T861工程/从零写测试程序.md
  - 10_资料蒸馏/T861工程/LoadBoard接口与板型.md
  - 10_资料蒸馏/T861工程/课本_T861板卡与编程.md
  - 10_资料蒸馏/T861工程/MSL编程手册.md
  - 10_资料蒸馏/T861工程/测试板硬件连接.md
  - 10_资料蒸馏/T861工程/T02_CURRENT测试流程.md
  - 10_资料蒸馏/T861工程/七项测试流程.md
  - 10_资料蒸馏/T861工程/调试案例与数据判断.md
  - src/data/stations.json#S23
---

> 先对工程入口与通道映射，再从采样语句倒推激励条件，最后按工位写入分 bin。

## 工程入口为什么先核对文件与对齐

- `MSL` 把测试代码与物理板卡解耦，工程须先备齐 `multisite` 源码、头文件和 `.map` 映射文件，同一份代码才能驱动多工位。
- 按“编译成 `DLL` → 三处数目对齐 → `OFFLINE` 跑流”顺序核查，能先拦住漏生成测试项文件或旧 `DLL` 覆盖新代码的问题。
- 若改码后未重编或方案项数、程序目录 `T0x` 文件数、`VirtualATE` 测试列表不一致，产线会跑出漏项或过期判据，把不良片放行到客户板。

## 从工程入口到原理图通路怎么追

| 追查环节 | 看哪个文件或入口 | 核对什么关键项 | 错配的后果 |
|---|---|---|---|
| 工程集成与编译 | `user.h`、`user.cpp`、`.map`、`GenerateResFile.bat` | `LegacyVATE*` 版本宏、`load_pinmap_file()`、编译 `0 error` 及三处条目对齐 | 漏文件或运行过期 `DLL`，改码不生效导致产线按旧条件错判 |
| 流程与函数入口 | `T01_OS`～`T07` 队列、`Txx_XXX(test_function& func)` | 前两行强转 `func.params` 取参数，按 `T01→T06→T07` 顺序串行执行 | 参数取错或测试顺序颠倒，前项残留或大电流损伤片漏出 |
| 母板与 `.map` 映射 | `LoadBoard V1.3`（双工位 `IDC64`）与 `.map` 表 | `SITE1` 用 `DVI11`/`OVI1`/`TMU5`，`SITE2` 用 `DVI13`/`OVI3`/`TMU6`，`PinNum` 从 `0` 递增至 `END` | 换工位沿用 `DVI11` 驱动错通道，测不到目标工位或供电异常 |
| 单工位板原理图 | `TLV70233_T861_1SITE_FT_V1`（`U1`=`TAT24`） | `DVI11_0F/S` 接 `VIN`、`OVI1_0F/S` 接 `EN`、`DVI11_1F/S` 接 `VOUT`，`TMU5A/B` 并 `ENS`/`OUTS` | 看错脚位或混接 `F`/`S` 线，供电与测压受线阻拉偏或通道打架 |

## 为什么要分 F/S 线并理解电容继电器

- `Force`（`F`）线走大电流会产生引线和插座压降，`Sense`（`S`）线几乎无电流并直接在 `U1` 引脚与 `F` 线汇合，构成 `Kelvin` 四线闭环测准芯片真实电压。
- `K1`（`KCvin`）与 `K2`（`KCvout`）为 `TQ2-5V` 继电器，线圈 `+` 接 `+5V`、`-` 分别接 `MUX2_4` 与 `MUX6_2`，控制 `C1`/`C2`（`1 µF`）在 `INF`/`OUTF` 上的接入或甩开。
- `OPEN` 时触点接常闭端使电容接入电路，`CLOSE` 时触点拨向悬空端把电容甩离电路，并非把电容或 `VIN` 短路到地；`KCvin`、`KCvout`、`Relay_20BankGnd` 的 `.map` 映射【待确认】。
- `TQ2-5V` 吸合与释放最大动作时间为 `3 ms`（不含弹跳），切继电器后必须跟 `delay(3)`；区分板载 `dc_connect` 与负载板 `relay_connect`，未等稳采样会把过渡态当结果。

## MSL 七段式为什么按这个顺序执行

- 单个测试项本质是一次受控实验：先准备好干净台面并归零，再切继电器、加电采样、撤电恢复，最后写数据分 `bin`。
- ①取 `func.params` → ②声明 `sfloat` 结果 → ③`dc_connect(..., CLOSE)` 与 `dc_force(..., 0, 0)` 三路归零防上电冲击 → ④`relay_connect` 切通路。
- ⑤`dc_force` 加激励 → `delay`/`delay_us` 等建立 → `dc_measure(..., 20, NO_DIFF_RANGE, 200)` 取平均降噪 → `dc_force` 归零下电。
- ⑥反向 `relay_connect(..., OPEN)` 与 `dc_connect(..., OPEN)` 恢复状态防污染下一项 → ⑦`data_log` 上报并分 `bin`，且 `dc_force` 量程必须包住设定值。

## 多工位结果怎样写入对应工位格

- `sfloat` 是 per-site 数组（`[0]` 对应第 1 个工位），写一次 `dc_force` 与 `dc_measure` 会自动并行作用于所有激活工位。
- 单工位下 `iq_load[0] = iq_load_in[0] + iq_load_out[0]` 可行，扩到多工位会漏算其余工位，须改用 `s_add` 或按 `CSC_LAST_SITE` 循环写入 `[s]`。
- 逐工位运算应写 `for (s = 0; s < CSC_LAST_SITE; s++) if (IS_SITE_ACTIVE)`，确保只计算并保存已激活工位的数据。
- 多工位复用共享通道时，用 `store_site_status()` 与 `activate_one_site(site)` 串行测量，结束后调用 `restore_site_status()` 还原工位掩码。

## 追查实例：`T02_CURRENT` 为什么按三段顺序测

- 读 `T02_CURRENT.CPP` 先圈出三处 `dc_measure` 采样语句再往前倒推供电、继电器、量程与负载；三段分别检验静态耗电、带载自身功耗与关断漏电。
- `iq_noload` 超标会在客户板上耗干待机电池；先接电容并用 `20 mA` 档（限额 `10 mA`）`5 V` 上电扛冲击，再切 `RANGE_200_UA`（`100 µA` 限额）测 `35 µA` 级小电流防精度损失 `500` 倍。
- `iq_load` 测重载下芯片自身额外消耗；`DVI_VOUT` 吸 `300 mA` 当电子负载，`s_add` 把输入电流与负值输出电流相加抵消负载电流（符号搞反会算出约 `600 mA` 假值）。
- `ishdn` 超标会使客户设备关机后仍持续放空电池，必须在最后拉低 `EN` 后测，且先 `CLOSE` `KCvin`/`KCvout` 甩开电容并断开 `DVI_VOUT` 防漏电污染。
- 流程 `4.2` 断开 `DVI_VOUT` 选用 `dc_connect` 还是 `relay_connect` 及 `4.3` 输入电压 `4 V` 的原文命令细节【待确认】。

## `T02_CURRENT` 从采样到判限怎么追

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 空载：电容接入，`VIN` 先 `20 mA` 档（`10 mA` 限）`5 V` 上电、`EN=2 V`，再切 `RANGE_200_UA`（`100 µA` 限） | `dc_measure(DVI_VIN, MEASURE_CURRENT, iq_noload, 20, NO_DIFF_RANGE, 200)` | 规格限 `≤55 µA`（典型 `35 µA`），`data_log` 选 `POWER_MICRO` | 待机耗电过大缩短电池续航；切档后未等稳采样会把冲击电流读进去 |
| 带载：`EN=2 V`，`DVI_VIN` 给 `400 mA`/`3.8 V`（`1 A` 档），`DVI_VOUT` 设 `-300 mA`/`-5 V` 吸流 | 分别测 `iq_load_in` 与负值 `iq_load_out`，调 `s_add` 相加写入 `iq_load` | 规格典型 `370 µA`，上限【待确认】 | 重载自身功耗偏高；漏用 `s_add` 会漏算多工位，符号算反得约 `600 mA` 假值 |
| 关断：`KCvin`/`KCvout` `CLOSE` 甩电容，断开 `DVI_VOUT` 令输出浮空，`OVI_EN=0 V`，`DVI_VIN` 切 `1 mA` 档（`4 V`【待确认】） | `dc_measure(DVI_VIN, MEASURE_CURRENT, ishdn, 20, NO_DIFF_RANGE, 200)` | 规格限 `≤2 µA`（`-40～85 °C`），`data_log` 选 `POWER_MICRO` | 关机持续漏电；未甩电容、未浮空输出或漏拉低 `EN` 会把漏电或 `Iq` 当 `Ishdn` |

## 工位结果怎样写入 `data_log` 与排障

- `dc_measure` 读回的只是 `sfloat` 原始数值，必须经 `data_log(func, test_no, test_val, power, fail_bin, notes)` 按 `power` 换算后对照限值窗才会判定 PASS/FAIL 并记入 `fail_bin`。
- `T02` 历史案例曾因 `power` 未配 `POWER_MICRO` 而显示 `0.0000`，因此读数为零时先核对 `data_log` 量级与限值符号（如 `OS` 负压窗口 `-0.9～-0.2 V`），再下硬件结论。
- `user_start_test()` 里的 `stop_on_fail_PPflag()`（`SOF`）或 `continue_on_fail_PPflag()`（`COF`）控制某个工位判 FAIL 后是立即停测该工位还是继续跑完后续项。
- 怀疑通路或通道状态与源码不符时，开启 `system_status_on()` 与 `system_status(ALL_PINS, ...)` 生成 `Debug_Info_DC.txt` 与 `Debug_Info_Relay.txt`，核对 Force/Sense、量程与 `MUX` 状态。

## 从入口到结果上机前自检表

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 在 VC++ 按 `F7` Build 并核对 `program/multisite/` 与 `.map` 产物 | 编译器结果、目录 `T0x` 文件数、`VirtualATE` 测试列表 | 编译 `0 error`，方案项数、`T0x` 文件数、测试列表条目三处完全对齐 | 漏生成项或加载过期 `DLL`，改码未生效导致产线按错误程序放行 |
| 在 `VirtualATE` 切 `OFFLINE` 模式运行全流程（`T01→T07`） | 模拟工位日志、子测试号 `test_no` 与 `fail_bin` 输出 | 流程无报错走完，各工位分 `bin` 正确、`test_no` 从 `0` 连续递增 | 上机后流程卡死、多工位数组写串，或缺少恢复段污染下颗器件 |
| 上机跑单项并调用 `system_status(ALL_PINS, ...)` 与 `data_log` 对账 | `Debug_Info_DC.txt`、`Debug_Info_Relay.txt` 及各工位实测读数 | 继电器开闭、`Force`/`Sense`、量程与 `power` 量级全部与源码一致 | 量程饱和、延时不足 `3 ms` 或单位错配导致整批假 FAIL 或假 `0.0000` |
