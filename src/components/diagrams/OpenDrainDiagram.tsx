import { useState } from 'react'
import { Choices } from './Controls'

export default function OpenDrainDiagram({ className = '' }: { className?: string }) {
  const [mode,setMode] = useState(1)
  const tau = [0,0.2,20][mode] // 微秒，负载 200 pF
  const path = Array.from({length:181},(_,i) => {
    const v = tau ? 1-Math.exp(-(i/180*10)/tau) : 0
    return (i?'L':'M')+(208+i*0.82)+' '+(136-90*v)
  }).join(' ')
  return <section className={'diagram '+className}><h3>动手看一眼：开漏输出的上升沿</h3>
    <Choices labels={['悬空无上拉','强上拉 1 kΩ','弱上拉 100 kΩ']} selected={mode} change={setMode}/>
    <svg viewBox="0 0 390 175" role="img" aria-label="NMOS 漏极接上拉电阻与负载电容，右侧为释放后的输出电压">
      <g className="wires"><path d="M87 62v27h-8v29h8v25m-10 0h20m-16 5h12 M72 90v26m-25-12h25 M87 76h55v21m-11 0h22m-22 6h22m-11 0v39m-10 0h20"/>
        {mode>0 && <path d="M87 24v9h-5v22h10V33h-5m0 22v7"/>}
        <path d="M208 30v106h149"/><path d={path} stroke="var(--primary)"/>
      </g><text x="70" y="18">VDD</text><text x="104" y="62">OUT</text><text x="9" y="105">Gate</text><text x="153" y="107">C</text><text x="210" y="23">Vout</text><text x="305" y="157">10 µs</text>
    </svg>
    <p>取负载电容 200 pF，释放前输出为低。<output>τ = {tau ? tau+' µs' : '无充电通路'}</output>。</p>
    <p>{['输出维持在约 0 V 的示意初态，实际浮空电平不确定。逻辑失效，100 kHz 和 400 kHz 都无法可靠通信。','30%–70% 上升时间约 0.17 µs，按上升沿判断，100 kHz 和 400 kHz 均可。强上拉增加灌电流，须核对低电平 V_OL。','30%–70% 上升时间约 17 µs，100 kHz 和 400 kHz 均太快。'][mode]}</p>
  </section>
}
