---
id: a-c
title: 用 C 读懂工位循环
question: 循环下标一变，结果写进哪个数组元素？
minutes: 10
status: pending
testRefs: []
codeRefs: []
sources:
  - 10_资料蒸馏/T861工程/基础C代码示例.md
  - 10_资料蒸馏/T861工程/从零写测试程序.md
  - 10_资料蒸馏/T861工程/MSL编程手册.md
  - 10_资料蒸馏/工具与协作/MSL编程与工程检查.md
  - 10_资料蒸馏/STS8200标准参考库/04_API_01_系统函数.md
  - 10_资料蒸馏/STS8200软件与PGS.md
  - 10_资料蒸馏/器件_GX100/课件_8200测试机代码基础算法.md
  - 30_学习与记忆/40_错题与踩坑.md
  - 30_学习与记忆/30_已确认长期决策.md
  - src/data/stations.json
---

> 下标 `i` 从 `0` 对应 `Site 1`，结果写进数组 `[i]` 并回填该工位。

## 为什么循环下标与数组下标按工位对齐

- `for` 按 `0` 到 `N-1` 依次寻址硬件工位
- 数组 `[i]` 存第 `i+1` 颗芯片的实测值
- `SetTestResult` 按下标 `i` 回填工位分 `Bin`
- 写死 `[0]` 会漏测副工位并放行不良芯片
- 先硬件并行采样再进循环读回，防串扰

## 真实工位循环：`for`、`adresult[i]` 与 `SetTestResult`

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| `STS8200` 并测采样：`dvi0.MeasureVI(MI, 100, 30);` 后执行 `for (i=0; i<SITENUM; i++)` | `adresult[i] = dvi0.GetMeasResult(i);` 按循环下标读取电流 | `i=0` 对应硬件 `Site 1`、`i=1` 对应 `Site 2`；`adresult[i]` 存对应工位读数 | 只写 `adresult[0]` 或少跑循环，`Site 2` 及后续工位无数值把坏片放行客户板 |
| 按参数绑表：`CParam *ICC = StsGetParam(funcindex, "ICC");` 后在循环内上报 | `ICC->SetTestResult(i, 0, adresult[i]*1000);` | `ICC` 指向测试项参数对象而非单站；`sSiteID=i`（`0=Site 1`）、`sSubUnitID=0`（单元 `1`） | 指针与数值混写，或 `VIN_L` 段误调用 `VIN_H->SetTestResult`，致报表空白或错判 |
| 校验工位总数与量级：`PGS` `SiteCnt` 对齐代码 `SITENUM`，乘系数（如 `*1000` 转 `mA`） | 回填后的 `TestUI` 各工位参数数值与分档结果 | `SiteCnt` 与 `SITENUM` 必须一致；单子单元第 `2` 参恒 `0`；多站 `SiteCnt` 冲突【待确认】 | `SiteCnt=1` 混配 `SITENUM=2` 丢工位结果；漏乘换算系数把超标器件判入良品 |

## 为什么参数结构体与 `sfloat` 分工管参数和工位

- 参数结构体对应测试项，而非单个硬件工位
- `sfloat` 自动为每个硬件工位开一格存数
- `T861` 用定长数组存读数，禁用裸指针
- 标量 `float` 存共用激励，不按站拆分
- `void` 写全形参可在编译期拦住错传参

## 结构体指针、`sfloat` 多工位数组与变量

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| `T861` 取参：`Txx_XXX_params *ours = (Txx_XXX_params *)func.params;` 放函数首部 | 读取测试方案下发的条件字段与 `ours->fail_bin` | `ours` 结构体存该测试项共用条件与失效 `Bin`，固定放七段式第 `1` 段 | 漏写强转或错改结构体字段，令整批芯片按错误限值或错误 `fail_bin` 分档 |
| 建多站格子：`sfloat result1 = {0.0};`、`sfloat volt_buf[8];`（`VC++ 6` 禁 `sfloat x{0.0};`） | `result1[0]` 对应 `Site 1`，带载用 `s_add(iq_load, iq_in, iq_out)` | `sfloat` 按激活工位自动分格；`s_add` 对全部工位同步相加 | 写成 `iq_load[0]=iq_in[0]+iq_out[0]` 只算 `Site 1`，其余工位高耗电芯片流出 |
| 声明基础类型：`int ch_idx;`、`float set_v = 3.25f;`、`unsigned char bin_id = 1;` | 编译器校验 `void Demo_Single_For(void)` 返回值与空形参 | 全例仅用 `4` 种基础类型与定长数组，无 `*` 指针运算；`void` 双向锁死防传错参 | 括号留空不写 `void` 放过错传参；用普通 `float` 存多站测值使各工位互相覆盖 |

## 为什么多工位多通道采用单双层 `for` 遍历

- 单层循环遍历多通道，或按站读回结果
- 双层循环外层切工位、内层扫全部通道
- 共享资源须 `activate_one_site` 隔离
- 切站后漏调恢复函数会令后项漏测整站
- 多工位用 `IS_SITE_ACTIVE` 跳过空站

## 单层通道循环、双层工位循环与活跃位

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 单层通道循环：`dc_init(DVI_GROUP)` 后 `for (ch_idx=0; ch_idx<8; ch_idx++)` 加 `10 mA`/`3.3 V`、等 `200 µs` | `dc_measure` 存入 `volt_buf[ch_idx]`（`USER_MAIN_TEST` 扫 `14` 路 `0.01 A`/`5.0 V`、`300 µs`） | `ch_idx` 从 `0` 递增对应 `8` 个通道格子；超 `3.5 V` 或低于 `3.0 V` 记入 `bin 99` | 跳过初始化或未等 `200 µs` 稳态即取样，把上电毛刺当芯片稳压输出误判 |
| 双层站点×通道：`for (site_loop=0; site_loop<4; site_loop++)` 调 `activate_one_site(site_loop)`，内层 `ch_loop<6` 加 `5 mA`/`2.5 V`、`150 µs` | `dc_measure` 写入二维定长数组 `result[site_loop][ch_loop]` | `<2.3 V` 记 `99`、`>2.7 V` 记 `98`、中间记 `1`；循环外必调 `restore_site_status()` | 漏写 `restore_site_status()` 使机台停在末站激活态，后续测试项整站漏测 |
| 活跃工位与多单元：`for (s=0; s<CSC_LAST_SITE; s++) if (IS_SITE_ACTIVE)`；`8200` 双层 `i<nSite`、`j<nSub` | `MeasR[s]` 仅计算已激活工位；`ICC->SetTestResult(i, j, val)` | `j` 从 `0` 对应子单元 `1`；循环变量用 `s` 时须核 `IS_SITE_ACTIVE` 宏是否绑死 `site` | 照抄宏名致编译或工位错位，读取未上料空插座垃圾数据污染良率统计 |

## 为什么 `if` 分档与 `&&`/`||` 决定好坏出货

- `if` 把实测值按上下限分入对应好坏 `Bin`
- `&&` 要求多条件或掩码全部成立才算通过
- `||` 满足任一越界条件即刻判入废品 `Bin`
- 逻辑符号写反会把良品误杀或放走坏片
- 多区间用 `else if` 串联，先卡边界再归类

## 条件分支、逻辑运算符与 `Bin` 判定

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 多区间分档：`if (v < 2.0f)` / `else if (v >= 2.0f && v <= 4.0f)` / `else` | 比较实测电压与上下限，输出 `bin_id` | 区间内（`2.0～4.0 V`）归 `bin 1`；越界分归 `99`、`98`（量产 `Bin` 号以方案为准【待确认】） | 误把 `&&` 写成 `||` 使任意实数恒真，欠压或过压芯片全部混入良品 `bin 1` |
| 单条件超限：`if (volt_buf[ch_idx] > 3.5f || volt_buf[ch_idx] < 3.0f)` | 命中越界条件后调用 `data_log` 写入 `bin 99` | 高于 `3.5 V` 或低于 `3.0 V` 任一成立即判 `FAIL` | 误写成 `&&` 要求同一值既大于 `3.5 V` 又小于 `3.0 V`，判限分支永不触发 |
| `8200` 位掩码联判：`if ((FUSE_R23_16[i]==0xA9) && ((FUSE_R15_8[i]&0xF8)==0x48) && ((FUSE_R7_0[i]&0x0F)==0x00))` | 从机 `0x91` 读 `0xA4`/`0xA5` 三段熔丝存入 `[i]` | 三条全真调 `FUSE_B4_02->SetTestResult(i, 0, 1)`（`PASS`），否则写 `-1`（`FAIL`） | `&&` 写为 `||` 或漏掩码，把熔丝校准失效的坏芯片放行到客户板 |

## 为什么教学伪代码不能直接照搬上机编译

- 教学示例只搭逻辑骨架，语法须对官方手册
- 真机按 `pinmap` 名驱动，非伪数组下标
- 数值与单位宏缺空格会触发大量编译报错
- `power` 与表头错配会让微安读数变零放行
- 跨平台混抄 `adresult` 等写法会编译失败

## 教学示例与官方手册原型核对

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 引脚与单位空格：`dc_force` 传 `.map` 引脚名（如 `DVI_9_0`），写 `0.0 mA`、`200.0 uA` | 编译器核对引脚宏定义及数值与单位宏间空格 | 示例 `DVI[ch_idx]` 非真机语法；禁止抄 `10mA`/`100uA` 无空格旧写法 | 缺空格触发大量 `C2059` 编译报错；传未定义 `DVI[]` 数组无法生成 `DLL` |
| `data_log` 补全参数：`data_log(func, test_no, result[site][ch], POWER_UNIT, fail_bin, notes)` | `test_no` 从 `0` 起、`notes≤12` 字符、`power` 对齐 `dt_data.power` | 手册无 `POWER_V`，须用 `POWER_UNIT`/`MILLI`/`MICRO`；传标量非整行 `result[site]` | 传 `result[site]` 一整行致参数类型错；`power` 错配让 `T02` 微安值报 `0.0000` 放行漏电片 |
| 核对变量与平台差异：核查 `measure`/`volt`、`adresult` 与 `RANGE_*` 声明 | 当前工程头文件原型与平台实测源码 | 示例 `measure`/`volt` 属笔误；`adresult` 属 `STS8200`；`RANGE_*` 依本工程头文件【待确认】 | 跨机台硬套 `adresult` 或错拼量程宏，导致编译失败或测量档位饱和 |
