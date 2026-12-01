---
id: a-msl
title: MSL 七段式
question: 哪句建条件、哪句采样、哪句撤激励？顺序换了坏在哪？
minutes: 12
status: pending
testRefs: []
codeRefs: []
sources:
  - 10_资料蒸馏/工具与协作/MSL编程与工程检查.md
  - 10_资料蒸馏/T861工程/MSL编程手册.md
  - 10_资料蒸馏/STS8200标准参考库/04_API_01_系统函数.md
  - 10_资料蒸馏/T861工程/从零写测试程序.md
  - 10_资料蒸馏/T861工程/基础C代码示例.md
  - 10_资料蒸馏/T861工程/课本_T861板卡与编程.md
  - src/data/stations.json
---

> force建条件，measure采样，归零OPEN撤激励；换序热切、采假或串扰。

## 为什么测试项按 MSL 七段式走

- `MSL` 面向器件引脚编程，同一代码自动并行跑多工位
- 单项测试是一次受控实验，须先清台面再加电读取
- 建条件与加激励分开，防止继电器未稳先带电冲击
- 先采样后撤激励并冷切还原，保证读数真实且无残留
- 乱序会测出假良率，把欠压或漏电坏片放给客户板

## 七段式顺序与每段作用对照

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 建条件（①~④）：取 `func.params`、建 `sfloat`、`dc_init` / `dc_connect(..., CLOSE)` 与 `dc_force(..., 0, 0)` 归零，再 `relay_connect(..., CLOSE)` | 板载通路、负载板继电器状态与零偏初始态 | 各工位通路与引脚一一对应、初始零偏无残压 | 通道未归零即合闸产生上电浪涌，打伤芯片引脚保护结构 |
| 加激励：调 `dc_force(pin, current, voltage, c_range, v_range)` 给芯片施加目标电压或电流 | 施加端预设目标与实际供电或拉载钳位状态 | 供电设电压与限流、拉载设负流与钳位，量程须包住设定值 | 量程过小打满读假值；限流设低拉塌 `VOUT` 把好片判废 |
| 等待：切继电器后调 `delay(3)` 等 `3 ms`，微秒级建立调 `delay_us()` 等稳态 | 等待后的回路建立波形与稳定偏置电平 | 延时覆盖机械吸合、电容充放电与表计 `200 µs` 校正 | 未等稳即采样抓到弹跳毛刺或充电过渡态，读数虚高误判 |
| 采样：调 `dc_measure(pin, mode, result, ave_num, d_range, wait_us)` 或先 `tmu_arm` 后 `tmu_read` | 存入 `sfloat` 数组的各工位电压、电流或时间均值 | 单端设 `NO_DIFF_RANGE`，常见 `ave_num=20`、`wait_us=200` 降噪 | 模式或极性设错读成反向假值，把漏电或超时芯片放行 |
| 判限：逐工位用 `s_add` / `s_subtract` 或 `CSC_LAST_SITE` 换算后交 `data_log` 比对上下限 | 换算后的实测参数与 `SOF` / `COF` 判定结果 | 只卡官方 `Min` / `Max` 保证窗，严禁把 `Typ` 当卡控限值 | 多工位只算 `[0]` 漏判其余站，或错用 `Typ` 批量误杀良品 |
| 撤激励：先 `dc_force(..., 0, 0)` 下电，再 `relay_connect` / `dc_connect` 设 `OPEN`，串行时 `restore_site_status()` | 各引脚归零电平、触点断开态与激活工位掩码 | 必按先归零后 `OPEN` 冷切换，工位掩码复原到进项前状态 | 带载热切换打弧抬高接触内阻；残留通路或工位污染下项 |
| 记录：调 `data_log(func, test_no, test_val, power, fail_bin, notes)` 分档，排障配 `system_status` | 分档结果、`test_no` 序列与 `Debug_Info_DC.txt` 快照 | `test_no` 从 `0` 连续编号，`power` 对齐量级，`notes` `≤12` 字符 | 量级错配把微安漏电读成 `0.0000`，将高耗电坏片流向客户 |

## 为什么建条件先做 Pinmap 再闭合通路

- `.map` 把引脚名绑到物理通道，实现多工位同码运行
- `dc_init` 一键复位通道组，清除前序测试残留配置
- `dc_connect` 管板载开关，`relay_connect` 管负载板
- `CLOSE` 只代表继电器吸合，电路通断取决于常闭常开端
- 通道错位或错切电容，客户板失效器件会在误判中漏出

## 建条件：Pinmap、`dc_init` 与两类继电器

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| `.map` 映射：按 `<Board>_<Slot>_<Channel>`（如 `DVI_9_0`）填各 `site` 列，末行写 `END` | `GenerateResFile.bat` 生成的资源表与 `load_pinmap_file()` 返回 | `PinNum` 从 `0` 连续递增且无空行，`#` 定义组、`NONE` 作虚拟源 | 存在空行或槽道写错导致工位资源错配，测到空脚或相邻通道 |
| 通道初始化：调 `dc_init(pin)` 初始化单脚或引脚组（`STS8200` 可用 `STSInitAllVI` 批量初始化） | 板卡复位后的默认量程与输出状态 | `STSInitAllVI` 按左到右顺序初始化且不支持浮动源，最多 `32` 路 | 前项残留量程或钳位带入本项，小信号测试直接撞限失真 |
| 板载开关：`dc_connect(pin, CLOSE)` 连仪器到负载板，`DVI` 含 `CLOSE_S` / `CLOSE_F` / `CLOSE_M` | 板载 `Force` / `Sense` / `Meas` 继电器闭合状态 | 仅测不加电可用 `CLOSE_M` 高阻接法，常用先记 `CLOSE` / `OPEN` | 误接 `Force` 与芯片输出顶牛，或与 `relay_connect` 混用报错 |
| 外围继电器：`relay_connect(pin, CLOSE/OPEN)` 控 `MUX` / `CBIT` / `DIB` 驱动继电器 | 负载板支路实际接入状态（如 `KCvin` `CLOSE` 甩电容、`OPEN` 接入） | 切后按继电器动作时间等待（`T861` 常配 `delay(3)`），防看错常闭端 | 关断漏电未甩电容被电容漏电垫高，误杀正常微安级待机器件 |
| `STS8200` 绑定：`HardWareCfg()` 调 `STSSetMultiSite` 与 `STSCBIT128MultiSiteBind` | `STSEnableCfgCheck()` 硬件资源自检结果 | 最大 `16` 工位，`OVI40` 按 `4` 路一组绑定、`FOVI100` 按单通道绑定 | 通道重复绑定或物理板卡少于配置报错停机，或 `CBIT` 误动未绑通道 |

## 为什么加激励分主从量且必等建立

- `dc_force` 同时设电压与电流，实际模式由负载先撞谁决定
- 供电时电流是限额，恒流拉载或开短路时电流是目标
- 上电瞬间有电容浪涌冲击，须先大量程扛过再切小档精测
- 改完状态必等稳，否则采到的全是开关弹跳与过渡态
- 漏等或钳位失控流到客户板，会导致续航缩短或烧板

## 加激励与等待：`dc_force`、`unit` 宏与延时

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 恒压供电：`dc_force(pin, limit_I, target_V, c_range, v_range)`（如 `400.0 mA`、`3.8 V`） | 电源输出电压建立值与负载实际消耗电流 | 量程须包住设定值；数字与 `unit` 宏间留空格（如 `10.0 mA`），`RANGE_*` 以头文件为准【待确认】 | 电流限额过小拉塌输出电压；量程过小打满或旧粘连写法编译报错 |
| 恒流与吸流：`dc_force` 设目标电流与电压钳位（如开短路 `−200.0 uA` / `−2.0 V`，吸载 `−300.0 mA` / `−5.0 V`） | 钳位内的引脚二极管压降或负载端电压 | 四象限源（`DVI` / `OVI`）电流符号由负载决定，单象限源取绝对值 | 符号写反变反向灌电烧片，或无电压钳位在引脚开路时电压跌穿 |
| 两段切档：先 `20 mA` 大档扛上电浪涌，延时稳态后再切 `200 µA` 小档 | 稳态后的微安级静态电流 | 五参数 `dc_force` 重载默认值以当前工程头文件为准【待确认】 | 小档直上电撞钳位打满；大档直测微安电流精度损失数百倍 |
| 延时等待：`T861` 毫秒用 `delay()`、微秒用 `delay_us()`；`STS8200` 用 `delay_ms()` / `delay_us()` | 等待结束后的稳态直流或建立后信号 | 每次继电器切换、改档或加电后须有流程与硬件依据的延时 | 跳过延时采样读到未吸稳触点弹跳，或空跑过大延时拖慢量产节拍 |
| 时间测量建条件：`tmu_start_trigger_setup` / `tmu_stop_trigger_setup(pin, ref, slope, range)` 后调 `tmu_arm(pin)` | `TMU` 武装待命状态（随后由 `dc_force` 快跳 `EN` 启动计时） | `tmu_arm` 必须先于被测边沿跳变；`POS_SLOPE` / `NEG_SLOPE` 匹配真实沿 | 先拉 `EN` 再 `tmu_arm` 漏抓起点沿，计时一直卡死直到超时 |

## 为什么采样先校表平均再按量级判限

- `dc_measure` 改表设置默认需 `200 µs` 校正时间
- 先 `dc_measure_setup` 预设表，可用继电器延时抵消等待
- `ave_num` 多次平均压随机噪声，但消不掉系统偏置
- 多工位用 `sfloat` 按有效位同步算，不能只算 `[0]`
- `data_log` 单位倍率错位把漏电变零，坏片会流出

## 采样与判限：`dc_measure`、`sMath` 与 `data_log`

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 测量采样：调 `dc_measure(pin, mode, result, ave_num, d_range, wait_us)`，前配 `dc_measure_setup` | `sfloat` 结果（`MEASURE_VOLTAGE` / `MEASURE_CURRENT` / `DVI` `MEASURE_DIFF_VOLTAGE`） | 六参数重载默认值以工程为准【待确认】；差分测压须始终指定 `d_range` | 漏配差分量程或未等 `200 µs` 校正即读，随机噪声与偏置叠加超标 |
| 硬件计时采样：`tmu_read(pin, Tstartup, 10e-3f)` 读取双边沿时间差 | 存入 `sfloat` 的微秒级时间差结果 | 第 `3` 参数 `10 ms` 为默认超时等待而非时间分辨率，需匹配真实脉宽 | 把超时时间当分辨率错算裕量，或超时短于启动时间截断真实读数 |
| 多工位运算：用 `s_add` / `s_subtract` 或 `for(site=0; site<CSC_LAST_SITE; site++) if(IS_SITE_ACTIVE)` | `active_site[]` 掩码下全部激活工位的派生计算值 | `VC++ 6` 用 `sfloat x = {0.0};` 初始化；循环变量改名 `s` 勿硬套 `IS_SITE_ACTIVE` | 只写 `res[0]` 使第 `2` 站以后全是零；变量改名硬套宏导致编译错位 |
| 记数分档：`data_log(func, test_no, test_val, power, fail_bin, notes)` | 各子测试号分 `bin` 结果与显示量级换算值 | `test_no` 从 `0` 起连续，常用 `POWER_UNIT` / `POWER_MILLI` / `POWER_MICRO`（旧工程序号跨库【待确认】） | 漏传 `notes` 或重复乘 `1000` 双重换算，界面与限值单位撕裂放行坏片 |
| 失效流控：`user_start_test()` 配 `stop_on_fail_PPflag()`（`SOF`）或 `continue_on_fail_PPflag()`（`COF`） | 单个工位判定失败后后续测试项是否继续执行 | `SOF` 遇坏立即停测该站；`COF` 跑完全流程（可用 `deactivate_fail_site` 停用坏站） | 开启 `SOF` 但未配安全下电，后续测试或夹具退出时仍带高压伤器件 |

## 为什么必须先归零下电再断开恢复

- 断开通路前先归零下电，保障继电器在零电流下冷切换
- 带载强断产生高压尖峰电弧，烧蚀触点抬高接触电阻
- 测完不还原电路与掩码，残压和状态会串扰下一项
- 串行改了激活工位，结束不恢复会漏测后续工位
- 触点老化与残压误判若流出，会引发批量客户投诉

## 撤激励与恢复：冷切、工位复原与快照

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 下电与断开：先 `dc_force(..., 0.0 uA, 0.0 V, ...)` 归零，再反向 `relay_connect` 与 `dc_connect` 设 `OPEN` | 归零后回路电流与继电器全部释放状态 | 先退大电流负载留安全钳位再关使能与电源，切换后补 `delay(3)` | 带载断开产生反冲电弧烧毁触点，或残余高电平带进下一项测试 |
| 串行工位复原：共用资源前后调 `store_site_status()`、`activate_one_site(site)` 与 `restore_site_status()` | 逐工位独立测完后的系统激活工位掩码 | 也可用 `BEGIN_SERIAL_BLOCK` / `END_SERIAL_BLOCK` 成对包裹串行区段 | 忘调 `restore_site_status()` 使后续并测项只剩最后激活的单个工位运行 |
| `STS8200` 串行与保护：`BEGIN_SINGLE_SITE(i)` / `END_SINGLE_SITE()` 或 `STSSetSiteStatus` 配 `SetupFailSite()` | `STSGetSiteStatus` 回读状态与失效工位安全态 | 宏必须成对使用；`STSSetSiteStatus` 后必须按存档恢复原工位掩码 | 单工位宏不成对引发不可预料错误；`FailStop` 后失效站悬在带电危险态 |
| 故障掉电与调试：`#define POWERDOWN` 配 `power_down()`；疑难排障开 `system_status_on()` 与 `system_status()` | `Debug_Info_DC.txt`（`Force` / `Sense` / 量程 / 供电）与 `Debug_Info_Relay.txt`（`MUX` / `CBIT`） | `power_down()` 须在 `user.cpp` 按具体器件参数实现【待确认】 | 盲猜通路状态改错代码；未实现安全掉电序列让故障芯片持续发热烧板 |

## 为什么七段顺序颠倒会测坏或采假

- 七段对应硬件物理建立因果，不能凭直觉挪动语句位置
- 先闭合后归零或先 `OPEN` 后下电，都会损坏开关触点
- 省掉等待就采样，平均再多次也消不掉弹跳与建稳偏差
- 激励跳变后才武装计时器，必然错过起点边沿导致超时
- 顺序错乱产生的假数据若流出，会引发客户板上电失效

## 顺序换了坏在哪：典型乱序故障对照

| 施加什么 | 读什么 | 判什么 | 不合格的后果 |
|---|---|---|---|
| 先 `dc_connect(..., CLOSE)` 后 `dc_force(..., 0, 0)`，或未归零直接 `OPEN` | 合分闸瞬间浪涌电流与多轮复测触点压降 | 必须先 `dc_force` 归零建安全条件，再闭合或断开物理开关 | 热切换打弧烧蚀继电器致接触阻抗漂移，并带电冲击损坏器件 |
| 切 `relay_connect` 或切电流档后跳过 `delay` 直接调 `dc_measure` | 首笔 `sfloat` 读数与复测波动值 | 切继电器后留 `delay(3)`，改表或切档留足建立与 `200 µs` 校正 | 采样抓进触点弹跳毛刺或充电电流，静态功耗虚高误杀良品 |
| 先调 `dc_force` 拉高 `EN` 再调 `tmu_arm(TMU_EN)` | `tmu_read` 返回结果与超时标志 | `tmu_start_trigger_setup` / `tmu_stop_trigger_setup` 与 `tmu_arm` 必须排在边沿跳变前 | 计时器错过 `EN` 上升沿一直等到 `10 ms` 超时，启动时间测不出 |
| 漏调 `OPEN` 断开或跳过 `restore_site_status()` 直接进下一项 | 下一测试项底噪漏电与各工位激活状态 | 第六段撤激励与工位复原必须完整执行并先于下项开始 | 残压或 `MUX` 通路串扰下一项（如关断漏电虚高），多工位漏测坏片 |
| 未换算单位或跳过 `data_log` 判限，直接按旧习惯套用 `power` 常量 | 测试报告数值、`fail_bin` 与客户板实测表现 | 第七段核对 `test_no` 连续、`power` 与手册 `Min` / `Max` 窗口一致 | 小电流显示 `0.0000` 或正负限写反，批量放行不合格品至客户 |
