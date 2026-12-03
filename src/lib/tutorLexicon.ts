// 本地秒答引擎用的同义词 / 缩写 / 实体词典。
// 命中组里任一别名，就把整组别名以较低权重并入查询；实体用于给对应芯片/机台所在的块加分。

export type TermEntry = { term: string; en?: string; zh?: string; aliases?: string[] }

/** 手写同义词组（工单列出的最低覆盖面）。每组内任意一项命中即整组扩展。 */
export const SYNONYM_GROUPS: string[][] = [
  ['LDO', '低压差', '线性稳压器', 'Low Dropout'],
  ['压差', 'Dropout', 'VDO', '跌落'],
  ['静态电流', 'Iq', 'IQ', 'IDDQ', '待机电流', '静态功耗'],
  ['开路', '短路', 'OS', 'Open Short', '连通', '通断'],
  ['推挽', 'Push-Pull', '推拉'],
  ['开漏', 'Open-Drain', 'OD'],
  ['上拉', '上拉电阻', 'Pull-up', 'Pull Up'],
  ['四线', 'Kelvin', '开尔文', '四线法', 'Force Sense'],
  // 机台与芯片
  ['8200', 'STS8200'],
  ['T861'],
  ['S100'],
  ['MS8000'],
  ['GX100'],
  ['GX1831'],
  ['74LS138', '138 译码器', '138'],
  ['DIO'],
  ['PPMU'],
  ['DPS'],
  ['TMU'],
  ['CBIT'],
  ['PGS'],
  // 统计
  ['Cpk', 'CPK', 'Cp', '规格限', '3σ', '标准差'],
  ['GRR', 'Gage R&R'],
  ['PAT'],
  ['Bin', '良率', 'Yield'],
  ['3σ', '标准差', '异常点'],
  ['继电器', 'Relay', 'Settling', '建立时间', '稳定时间'],
  ['I2C', 'I²C', '总线', 'SCL', 'SDA', '从机地址', 'ACK', '应答'],
  ['单总线', '1-Wire', 'OneWire', '寄生供电', '时隙'],
  ['温度', '温度码', 'ADC', '分辨率', '温差'],
  ['门限', '阈值', 'UVLO', '迟滞', 'Hysteresis'],
  ['启动时间', '软启动', 'Turn-on', '上升时间'],
  ['限流', 'OCP', '过流', '电流限制'],
  ['时序', '建立时间', '保持时间', '传播延迟', 'tPLH', 'tPHL'],
  ['测试项', '七项', '七个动作', '测试流程'],
  ['判限', '规格', '上下限', 'TestLimit', '停止限'],
  ['复测', '换位复测', 'retest', '重测'],
]

/**
 * 被点名的芯片/机台 → 所在块。章节加分对象由章节标题里是否出现该实体决定（见 localTutor.ts）。
 * narrow=true：只出现在少数几章的具体型号/机台，给 chunk 级与本章加成；
 * narrow=false：LDO、I2C、总线这类横跨整块的宽实体，只给块内章节一次小加成，不按 chunk 累加。
 */
export const ENTITIES: { name: string; aliases: string[]; block: string; narrow: boolean }[] = [
  { name: 'LDO', aliases: ['LDO', '低压差', '线性稳压器'], block: 'b2', narrow: false },
  { name: '8200', aliases: ['8200', 'STS8200'], block: 'b2', narrow: true },
  { name: 'T861', aliases: ['T861'], block: 'b2', narrow: true },
  { name: 'I2C', aliases: ['I2C', 'I²C'], block: 'b3', narrow: false },
  { name: '总线', aliases: ['总线'], block: 'b3', narrow: false },
  { name: '单总线', aliases: ['单总线', '1-Wire', 'OneWire'], block: 'b3', narrow: false },
  { name: 'GX100', aliases: ['GX100'], block: 'b3', narrow: true },
  { name: 'GX1831', aliases: ['GX1831'], block: 'b3', narrow: true },
  { name: '74LS138', aliases: ['74LS138', '138 译码器'], block: 'b4', narrow: true },
  { name: 'S100', aliases: ['S100'], block: 'b4', narrow: true },
  { name: 'MS8000', aliases: ['MS8000'], block: 'b4', narrow: true },
]

/** 手写组 + 由术语表 term/en/zh/aliases 自动补充的组（至少两个不同写法才成组）。 */
export function buildSynonymGroups(terms: TermEntry[]): string[][] {
  const groups = SYNONYM_GROUPS.map(g => [...g])
  for (const t of terms) {
    const names = [...new Set([t.term, t.en, t.zh, ...(t.aliases ?? [])]
      .filter((s): s is string => !!s && s.trim().length > 0)
      .map(s => s.trim()))]
    if (names.length >= 2) groups.push(names)
  }
  return groups
}
