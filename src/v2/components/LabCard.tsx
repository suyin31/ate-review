import OpenDrainLab from './labs/OpenDrainLab'
import KelvinLab from './labs/KelvinLab'
import LdoDropoutLab from './labs/LdoDropoutLab'
import OneWireLab from './labs/OneWireLab'
import I2cLab from './labs/I2cLab'
import CbitLab from './labs/CbitLab'
import ViQuadrantLab from './labs/ViQuadrantLab'

const labs: Record<string, typeof OpenDrainLab | undefined> = {
  'lab-open-drain': OpenDrainLab,
  'lab-kelvin': KelvinLab,
  'lab-ldo-dropout': LdoDropoutLab,
  'lab-1wire': OneWireLab,
  'lab-i2c': I2cLab,
  'lab-cbit': CbitLab,
  'lab-vi-quadrant': ViQuadrantLab,
}
const descriptions: Record<string, string> = {
  'lab-open-drain': '观察上拉电阻如何影响开漏输出。',
  'lab-kelvin': '追踪四线测量中的电流与电压路径。',
  'lab-ldo-dropout': '观察输入输出压差对稳压的影响。',
  'lab-i2c': '看一帧 I2C 怎么走完。',
  'lab-1wire': '辨认单总线上的复位与读写时隙。',
  'lab-vi-quadrant': '拖工作点看四象限怎么走。',
  'lab-cbit': '拨继电器看通路怎么通。'
}
export default function LabCard({ labId, caption }: { labId: string; caption: string }) {
  const Lab = labs[labId]
  return <aside className="v-card v-lab" data-lab={labId}><h3>动手试试</h3><p>{caption || descriptions[labId] || '探索本节的测试原理。'}</p>{Lab ? <Lab/> : <small>施工中</small>}</aside>
}
