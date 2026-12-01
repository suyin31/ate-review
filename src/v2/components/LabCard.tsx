import OpenDrainLab from './labs/OpenDrainLab'
import KelvinLab from './labs/KelvinLab'
import LdoDropoutLab from './labs/LdoDropoutLab'
import OneWireLab from './labs/OneWireLab'

const labs: Record<string, typeof OpenDrainLab | undefined> = {
  'lab-open-drain': OpenDrainLab,
  'lab-kelvin': KelvinLab,
  'lab-ldo-dropout': LdoDropoutLab,
  'lab-1wire': OneWireLab,
}
const descriptions: Record<string, string> = {
  'lab-open-drain': '观察上拉电阻如何影响开漏输出。',
  'lab-kelvin': '追踪四线测量中的电流与电压路径。',
  'lab-ldo-dropout': '观察输入输出压差对稳压的影响。',
  'lab-i2c': '对照时钟和数据线辨认 I²C 帧。',
  'lab-1wire': '辨认单总线上的复位与读写时隙。',
  'lab-vi-quadrant': '对照电压、电流方向辨认源测象限。',
  'lab-cbit': '查看继电器切换后的测试通路。'
}
export default function LabCard({ labId, caption }: { labId: string; caption: string }) {
  const Lab = labs[labId]
  return <aside className="v-card v-lab" data-lab={labId}><h3>动手试试</h3><p>{caption || descriptions[labId] || '探索本节的测试原理。'}</p>{Lab ? <Lab/> : <small>施工中</small>}</aside>
}
