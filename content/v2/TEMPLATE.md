# v2 正文模板（agy 写稿用）

每个模块一个文件：`content/v2/modules/<id>.md`，id 必须与 `src/data/v2/registry.json` 一致。

```md
---
id: b2-8200-uvlo
title: T04 四阈值与软扫/硬扫
question: 200 点 AWG 斜坡和 36 点软扫等价吗？TRIG_RESULT 怎么反查电压？
minutes: 4
status: verified          # verified | pending
testRefs: [t-uvlo]
codeRefs: [c-8200-awg-ramp]
sources:
  - 10_资料蒸馏/STS8200标准参考库/04_API_12_AWG.md
  - 30_学习与记忆/每日总结_小八/2026-10-21_调试总结.md
---

> 四阈值成对扫：上升找开通、下降找关断，差值就是芯片自己的防抖迟滞。

## 四阈值怎么扫

| 名称 | 条件 | 实测 | 物理意义 |
|---|---|---|---|
| `VIN_H` | EN 2 V，VOUT 挂 FI 0，VIN 0.4→4.0 V | `1.938 V` | 输入爬升越过 UVLO 上门限 |
| `VIN_L` | 4.0→0.4 V 回扫，VOUT 挂 FI −1 mA | `1.684 V` | 输入跌落触发关断 |

## 硬扫怎么反查电压

- 触发方向：`VIN_H`/`VEN_H` 用 `TRIG_RISING`，`VIN_L`/`VEN_L` 用 `TRIG_FALLING`
- `TRIG_RESULT` 返回采样点序号，`(int)` 强转后回 `awg` 数组反查电压
- 全量程没翻转时读回的是兜底值，先看触发标志再写结果

:::lab lab-ldo-dropout
```

## 硬规则

1. 开头 `>` 一句结论，**≤40 字**，回答 front-matter 里的 question。
2. 每个 `##` 小节只放**一种**结构：一张表、或一组短列表、或 ≤3 行正文。混排会被校验打回。
3. 表格列 ≤5，单元格里数值/引脚/API 用反引号包起来（渲染成等宽胶囊）。
4. 列表每项 ≤1 行、≤6 项；超过就拆小节。
5. 段落最多 3 行（约 90 字）；说不清就拆成表。
6. 交互电路用 `:::lab <labId>` 单独一行内嵌，labId 见 `specs/v2-structure.md` 第 3 节。
7. 事实只能来自 sources 里列出的资料；不确定标 `【待确认】`，status 写 pending。
8. 不写"某某被抽查""某某写错了"这类个人经历。
