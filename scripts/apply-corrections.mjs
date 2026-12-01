// 2026-12-01 原厂核实定论：把站点笔记里的旧表述就地纠正（精确字符串替换）
import { readFileSync, writeFileSync } from 'node:fs'
const root = new URL('..', import.meta.url).pathname

const edits = [
  // S9 · T06 启动时间：规格 3.234 V / 100 µs 已定论
  [
    '（另有 3.234 V 记录待确认）',
    '（规格书按 0.98 倍输出即 3.234 V 定义，工程复现用 1.6 V，两种口径都已核对）',
  ],
  [
    '（规格书典型值 100 µs 定义到 0.98 倍输出，另记空载 53 µs 待确认口径）',
    '（规格书典型值 100 µs，条件 COUT=1 µF、IOUT=300 mA，定义到 0.98 倍输出）',
  ],
  // S13 · DIO 的 T2 口径：硬件手册图 2-71～2-74 实锤
  [
    'T2（驱动后沿，变化听波形格式：NRZ 整拍不变、RTZ 回 0、RTO 回 1、SBC 翻成反码）和 T3（比较采样时刻，默认 20 ns）',
    'T2（动作点：NRZ 整拍不变、RTZ 回 0、RTO 回 1、SBC 取该位反相）和 T3（比较采样时刻，默认 20 ns，可以排在 T2 之前；纯驱动时只做 T1/T2 即可）',
  ],
  // S21 · GX1831 时序：datasheet 已核对
  [
    '待确认：课件“约 15μs 采样”与代码读位短采样窗（READ1–READ2 约 4μs）是否同一规范窗；复位 490/300μs 与 ≥480/≤240μs 的对应、LSB 依据的 datasheet 第 10 页、转换最大时间，均需 GX1831 datasheet 核对。',
    '已核（GX1831 datasheet，2026-12-01）：复位低电平正文写 ≥480µs、交流参数表写 ≥1ms，工程按较严的 1ms；读位 15µs 从时隙起始下降沿算，主机先拉低 ≥1µs 再释放并在窗口内采样；12 位转换规格书最长 1.5ms，项目方案留 10ms。仍存疑：仅凭“采样窗 4µs”判断不了主机采得偏早还是偏晚，需示波器实测。',
  ],
  // S29 · L293D：ST 与 TI 规格归属
  [
    '（注：该表钳位压降 V_F 条件印为 I_O=600nA，部分手册为 600mA，需核完整 PDF）',
    '（已核 ST 原表：钳位压降 V_F 典型 1.3 V、条件确实印 I_O=600 nA；TI 原表同一项为 ±0.6 A，nA 高度疑似误印但无官方勘误，答题两种写法都记。另注意：ST 版逻辑电源 V_SS 为 4.5–36 V，4.5–7 V 是 TI 版规格，不可混用）',
  ],
  [
    '（部分版本手册常见为 `600mA`），已标待核完整 PDF。',
    '（TI 版本该项为 `±0.6 A`；ST 的 nA 疑似误印但无官方勘误）。另：ST 版 `V_SS` 为 4.5\\\\~36 V，`4.5\\\\~7 V` 属 TI 版逻辑电源规格，不可混用。',
  ],
]

const path = root + 'src/data/stations.json'
let text = readFileSync(path, 'utf8')
let applied = 0
for (const [from, to] of edits) {
  if (text.includes(from)) {
    text = text.split(from).join(to)
    applied += 1
  }
}
writeFileSync(path, text)
JSON.parse(text) // 语法自检
console.log(JSON.stringify({ applied, total: edits.length }))
