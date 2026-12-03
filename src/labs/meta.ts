/** 交互电路实验室的目录信息：/labs 总览、/labs/:labId 标题、章节嵌入位都读这里。 */
export type LabMeta = {
  id: string
  name: string
  /** 一句话说清这颗芯片/这个测试项在演示什么 */
  desc: string
  /** 对应章节（数据里的 lab 字段就是这些 id） */
  chapter: string
}

export const LABS: LabMeta[] = [
  { id: 'n1', name: '测试机里的板卡怎么选', desc: '拖动需要的电压和电流，看哪一块 VI 板卡接得住、哪一块已经超限。', chapter: '1.3' },
  { id: 'kelvin', name: 'Kelvin 四线测量', desc: '切换两线与四线接法，调节引线电阻和测试电流，看测量误差从哪里来、四线又怎么把它绕开。', chapter: '1.4' },
  { id: 'vi', name: 'FPVI 源测与四象限', desc: '施流测压、施压测流，看板卡钳位、ESD 二极管与开短路判定怎么落在一个工作点上。', chapter: '2.7' },
  { id: 'ldo', name: 'LDO 压差、UVLO 与耗散', desc: '扫输入电压与负载，看 LDO 什么时候稳压、什么时候掉进压差区，以及耗散和 IQ 怎么跟着变。', chapter: '2.8' },
  { id: 'cbit', name: '继电器 CBIT 与切换时间', desc: '拨动继电器，看线圈、触点与测量的时序差在哪，为什么要等弹跳结束再测。', chapter: '2.11' },
  { id: 'i2c', name: 'I²C 一帧地址与时序', desc: '改从机地址、读写位与上拉，看 SDA/SCL 上的地址字节、应答位和上升沿。', chapter: '3.2' },
  { id: 'onewire', name: '单总线复位与时隙', desc: '切换从机在线与写入的 0/1，看一根线上复位脉冲、存在脉冲与时隙的长度。', chapter: '3.3' },
  { id: 'pushpull', name: '推挽 vs 开漏', desc: '对比推挽输出和开漏输出挂在同一条总线上的行为，理解为什么 I²C 这类总线必须用开漏加上拉。', chapter: '3.4' },
]

export const labMeta = (id: string): LabMeta | undefined => LABS.find(l => l.id === id)
