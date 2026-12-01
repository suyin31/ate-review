---
id: b4-ms8000-limit
title: C++ 内存模型与 TestLimit 多工位
question: 堆栈容器与工位下标怎么管？TestLimit 重载如何按工位给限值？
minutes: 10
status: pending
testRefs: []
codeRefs: []
sources:
  - 10_资料蒸馏/宏泰MS8000/MS8000_C++编程基础与内存模型_50期2培训.md
  - 10_资料蒸馏/宏泰MS8000/MS8000_TestLimit重载全解析_50期2培训.md
---

> 容器放堆配对释放，迭代器取有效工位，按测项与限值选 `TestLimit`。

## 为什么单位、const 与电流量程不能填错

- 单位与小数少零会让激励或判限放大千倍
- 不变参数须用 `const` 锁死防中途被改
- 枚举右值是常量，不代表左侧变量不可改
- 挡位选错会削顶烧脚或淹没微安级漏电
- 先试出合适固定档再切自动档，免得失真
- 量程错配会把漏电坏片放进客户省电板

## 默认单位、常量与量程实操

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 用科学计数法写参数：`1e-3`（`1 mA`）、`2.5e-6`（`2.5 uV`）、`100e3`（`100 kHz`） | 测试机默认单位：`A`、`V`、`ns`、`Hz`；`Delay(1, ms)` 带显式时间单位 | 默认时间写 `ns`，例程写 `50e-9`（`s`）与 `500*20 ns` 间隔，API 时间基数【待确认】 | 错把 `s` 当 `ns` 填延时，导致未稳采样或量产耗时暴涨 |
| 用 `const` 锁死配置：`const int sampleRate = 100e3`、`const double currentValue = -200e-6` | 变量声明顺序与 `PpmuIRange IRangeType = PpmuIRange::ppmu200uA` 左值可变性 | 变量须先声明后使用；左侧不加 `const` 仍可被改写，加 `const` 才成只读常量 | 运行中误改全局量程或采样率，同批芯片判限条件前后漂移 |
| 配 `PpmuIRange` 固定 `5` 档（`ppmu2uA`/`20uA`/`200uA`/`2mA`/`50mA`）或自动 `2` 档 | `ppmuSmartRange` 按上下限选档，`ppmuAutoRange` 多次测量找最佳档 | 固定档覆盖目标电流且留足裕量；已知上下限选 `ppmuSmartRange` 省时间 | 小档位测大电流削顶烧保护，大档位测微安漏电分辨率不足放走坏片 |

## 为什么硬件容器不能直接做加减

- 硬件指令按控制器、模块、引脚、动作链式执行
- `mtsPinListData` 是容器，绑定物理引脚
- `mtsPinData` 是单脚元素，存各工位读数
- 容器不能直接相减，测 `Iq_load` 须取单值
- 先提单值算 `fabs(Iin+Iout)` 再判限
- 符号算反会漏放高功耗芯片，耗干客户电池

## 链式调用、容器提取与派生计算

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 链式设继电器：`mtsHdw.Utility.Pins("K0,K1").SetState(UtilBitState::utilBitState0)` | 控制链路：`mtsHdw` → `Utility` → `Pins("K0,K1")` → `SetState`（`UtilBitState`） | 引脚须绑定物理硬件，不得构造非物理引脚列表；C++ 类封装替代易越界纯 C `struct` | 引脚未绑定或继电器错位，激励未送到 `DUT` 导致测试全盘失效 |
| 配 `DPS` `Pins("IN")` 与 `"OUT"` 的 `SetMode(meterCurrent)`、`SetCurrentRange(dps512mA)`、`Strobe(100e3, true, 800)` | 调 `Read(dpsNoStrobe, 100e3, pinListData1/2, dpsReadingFormatAverage, 800)` 后 `SetCurrentAndRange(dps512mA, 0)` | 先对 `pinListData1`（`0~350e-3 A`）与 `pinListData2`（`-350e-3~0 A`）判限防过流 | 未先判单路过流直接算差值，短路或虚焊坏片污染派生结果 |
| 用 `Value1 = pinListData1->Item("IN")` 与 `Value2 = pinListData2->Item("OUT")` 取单脚元素 | 读 `Value1->Value[0].siteValue` 存 `Iin[0]`、`Value2->Value[0].siteValue` 存 `Iout[0]` | 按 `Iq_load[0] = fabs(Iin[0] + Iout[0])` 算单值，调 `TestLimit` 判 `0~2e-3 A`（`unitAmp`） | 直接拿容器相减编译报错，或 `Iin` 减 `Iout` 漏负号导致高功耗坏片流出 |

## 为什么小栈禁大数组且堆容器必释放

- 默认栈仅 `8KB~16KB`，禁开大数组防爆栈
- 采样点数未知的容器必须用 `new` 放进堆区
- 测试机无垃圾回收，漏 `delete` 量产必崩
- 子指针 `Value1` 借指内部元素，禁止单删
- 先完成全工位读取，再 `delete` 容器并置空
- 容器置 `NULL` 后子指针即野指针，严禁再读

## 堆栈内存边界与容器生命周期

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 在栈上定义局部变量（`int revalue`、`string instanceName`、`double Iin[] = { 0.0 }`）与 `8` 字节指针变量 | 编译器自动在栈区分配并随函数退出回收；禁开 `char buf[1024*1024]` 类大数组 | `Iin[]` 自动推断长度为 `1` 并预留多工位下标扩展；大缓存一律迁出栈区 | 局部大数组撑爆 `8KB~16KB` 栈空间，量产测试程序异常崩溃 |
| 在堆上创建容器：`mtsPinListData *pinListData1 = new mtsPinListData();` | 显式 `()` 调用无参构造清空引脚列表与计数，跨 `MeasureVoltages` 与 `TestLimit` 传递 | 动态采 `20~100` 点且跨 API 传递的对象放堆区，栈区仅留 `8` 字节指针变量 | 误用栈对象跨接口传址或未清零计数，引发堆区数据错乱 |
| 测完执行 `delete pinListData1; pinListData1 = NULL;`，管控 `Value1` 与 `pCheckPin` | 检查子指针释放来源与容器置 `NULL` 后是否仍有解引用操作 | 严禁单独 `delete Value1`；容器释放后内部元素已销毁，原 `pCheckPin` 严禁再读 | 漏 `delete` 跑量产内存泄漏至卡死；重复 `delete` 或读野指针直接崩溃 |

## 为什么多工位必须用迭代器取下标

- 写死 `0..N-1` 下标遇屏蔽工位会越界崩溃
- 坏插座被 `Mask` 后，该工位不可再执行测量
- 迭代器只挑有效工位，保证 `Value[site]` 合法
- 全工位屏蔽时首步直接返回 `loopDone` 退出
- 先取有效工位号再读值判限，防止错位映射
- 工位下标错配会把坏片当良片发往客户板

## 多工位安全遍历与下标读取

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 四步遍历：`LoopStatus sitestatus = mtsExec.Sites.SelectFirst()` → `while (sitestatus != loopDone)` → `SelectedSite()` → `SelectNext(loopTop)` | `sitestatus` 状态与 `int site = mtsExec.Sites.SelectedSite()` 返回的物理工位号 | 首步定位首个未 `Mask` 工位（不固定为 `0`），全屏蔽时直接返回 `loopDone` 退出 | 写死下标读取屏蔽工位内存，引发数组越界或把空插座垃圾值记入良率 |
| 跑向量前先 `Connect(rlyDisconnect)` 再 `Connect(rlyPE)`，`Delay(2, ms)` 后跑 `Pat("vol_PATTERN").PatRun("")` | 在 `while` 循环内按 `site` 调 `TestLimit(site, instanceName.c_str(), patName.c_str(), ..., ResultVarFail)` | 按有效工位逐个判功能向量并触发失效停机，不漏判也不误判屏蔽工位 | 忘合 `rlyPE` 致功能全败，或按固定工位号上报把好工位判废 |
| `PPMU.Pins("check").ForceCurrent(ppmu2mA, 0.001, 2, -2)`，`Delay(3, ms)` 后 `MeasureVoltages(pinListData, 500, 20)` | 经 `pCheckPin = pinListData->Item("check")` 在循环内读 `double voltage = pCheckPin->Value[site].siteValue` | 调 `TestLimit(voltage, 0.9, 1.1, ..., 0.001, unitVolt, unitAmp, ...)` 判管脚压降 | 读错 `site` 下标把 `Site 0` 电压套给 `Site 1`，坏片混入良品出货 |

## 为什么 TestLimit 要按测项与限值选重载

- 测项按浮点、多脚容器、文本、向量分四大类
- 文本重载不进 STDF 不分 Bin，误用必漏坏片
- 量产硬编码防误改，研发读 Flow 表免重编译
- 寄存器码值须用格式参数覆盖默认十进制
- 先定测项数据类型，再按限值来源选对应重载
- 选错重载会让超限或功能坏片流出装板

## TestLimit 四大类重载与按工位给限值

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 单通道浮点（`1~6`、`8` 号）：传 `double ResultVal`；`1/8` 无限值（`8` 含 `TransFPGAVer`），`2/5` 硬编码，`3/6` 传 `userLimitName` | 对比 `ResultVal` 与代码限或 Flow 表限值；`5/6` 带 `TestLimitDataFormat` 覆盖 `formatstring` 切进制 | 重载总数 `14` vs `15`【待确认】；函数 `2` 原型 `18` 参（含 `site`）与例程 `14` 参无 `site`【待确认】 | 重载与签名错配致编译失败，或误用无限值重载让超差芯片不判废 |
| 多脚批量（`9~11` 号）：传 `mtsPinListData* ResultVal`；`9` 硬编码（`15` 参无 `site`）、`10` 仅记录、`11` 读 Flow 表 | 内部循环各脚与多工位并写 Datalog/STDF，不支持单脚自定义文本字符串 | 多脚共用同一限值时传容器指针；须算引脚差值时先拆单值再调浮点重载 | 容器误传单值重载报错，或共用宽限值掩盖单脚微安级漏电 |
| 纯字符串文本（`7`、`15` 号）：传 `const char* ResultVal/lowLimit/hiLimit`（`15` 为简化版） | 仅写纵向单行 Datalog；`TestLimitDataFormat` 仅做文本格式不做进制转换 | 不生成汇总统计、不写 STDF、不分 Bin、无 `ForceValue` 与失效停机能力 | 误用 `7`/`15` 号判电气参数，导致坏片不进 STDF 且全按良片流出 |
| 数字向量（`12~14` 号）：传 `patName`（`12` 判成败，`13` 硬编码错拍窗，`14` 读 Flow 表错拍窗） | 依向量执行结果或出错计数判 Pass/Fail，写入 STDF 与良率报表 | `1/3/5/6/7/8/10/11/12/13/14/15` 完整形参原型【待确认】，上机前须核官方 Help | 盲填缺省形参顺序，错改向量错拍门限导致译码功能坏片漏测 |

## 为什么失效停机后断电必须前置或入 PostBody

- 测项失败立即停机可省机时并防带病烧片
- 判限后同步按 `PassBin/FailBin` 分选装盒
- `ResultVarFail` 关停坏工位后普通代码跳过
- 断电写在判限后会跳过，坏工位带电易烧卡
- 先安全下电再判限，或将断电放进 `PostBody`
- 漏断电致探针带电拉弧或坏片二次击穿

## 失效停机、分 Bin 与下电收尾实操

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 传 `FlowResultVariable` 控制后续工位：代码中传 `ResultVarFail`，默认值为 `ResultVarNone` | 工位 Active/Selected 状态；文档另列 `ResultFail`/`ResultPass`/`ResultAll`（命名差异【待确认】） | 量产判废须显式传 `ResultVarFail`，禁用默认 `ResultVarNone`（只记结果不关工位） | 沿用 `ResultVarNone` 让坏片继续跑大电流或高压项，烧毁探针卡 |
| 在数值或向量类重载配置 `PassBin`、`FailBin`、`PassSort`、`FailSort`（映射 Flow 表同名 `4` 列） | 分选 Bin/Sort 号与 Flow 表汇总；`7`/`15` 文本重载不支持该 `4` 参 | 分选号须与产品 Flow 分 Bin 规格一致，仅数值、批量、向量类参与良率分选 | Bin/Sort 映射错位，把开短路或功能坏片装入良品盒发给客户 |
| 在 `TestLimit` 前先调 `ForceCurrent(ppmu2mA, 0, 2, -2)` 或 `SetCurrentAndRange(dps512mA, 0)` 下电，或放入 `PostBody` | `PostBody` 临时恢复工位权限；`ForceValue` 是否同步驱动硬件源与例程先显式 Force 存在差异【待确认】 | `TestLimit` 关停工位后普通语句跳过，下电与 `delete` 必须在关停前或 `PostBody` 内完成 | 把下电写在 `TestLimit` 后的普通代码段，导致坏工位带电取放料烧片或内存泄漏 |
