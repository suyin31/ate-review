import { useState } from 'react'
import { Slider } from './Controls'

export default function LdoDropoutDiagram({ className = '' }: { className?: string }) {
  const [vin,setVin] = useState(4)
  const [load,setLoad] = useState(150)
  const drop = load/1000*0.35
  const vout = Math.min(vin-drop,3.3)
  const color = vout<3.3 ? 'var(--danger)' : 'var(--primary)'
  const x = (v:number) => 211+(v-2.5)*43
  const y = (v:number) => 132-(v-2.3)*85
  return <section className={'diagram '+className}><h3>动手看一眼：LDO 压差</h3>
    <svg viewBox="0 0 390 165" role="img" aria-label="LDO 传输管与反馈控制，右侧显示当前负载的输入输出曲线及工作点">
      <g className="wires"><rect x="42" y="45" width="92" height="76" rx="4"/><path d="M7 65h64v5h31v-5h65m-96 12h31m-15 0v14m-16 0h34v16H71z M116 65v34h-11"/>
        <path d="M211 22v110h157"/><path stroke={color} d={`M211 ${y(2.5-drop)} L${x(3.3+drop)} ${y(3.3)} H${x(6)}`}/>
      </g><circle cx={x(vin)} cy={y(vout)} r="4" fill={color}/><text x="4" y="54">Vin</text><text x="137" y="54">Vout</text>
      <text x="59" y="140">LDO 反馈</text><text x="210" y="17">Vout (V)</text><text x="215" y="42">3.3</text><text x="204" y="153">2.5</text><text x="312" y="153">6 Vin (V)</text>
    </svg>
    <Slider label="输入 Vin" display={vin.toFixed(2)+' V'} min={2.5} max={6} step={0.01} value={vin} change={setVin}/>
    <Slider label="负载电流" display={load+' mA'} min={0} max={300} step={1} value={load} change={setLoad}/>
    <p>传输管 R_drop 取示意值 0.35 Ω，目标电压 3.3 V。</p>
    <output style={{color}}>Vout = {vout.toFixed(3)} V · {vout<3.3?'掉出稳压区，纹波与负载调整率恶化':'处于稳压区'}</output>
  </section>
}
