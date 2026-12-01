import { useState } from 'react'
import { Choices, Slider } from './Controls'

export default function KelvinDiagram({ className = '' }: { className?: string }) {
  const [mode, setMode] = useState(0)
  const [logI, setI] = useState(-1)
  const [wirePos, setWire] = useState(0)
  const current = 10 ** logI
  const wire = 0.01 * 200 ** wirePos
  const trueV = current * 0.1
  const measured = trueV + (mode === 0 ? 2 * current * wire : 0)
  const error = (measured / trueV - 1) * 100
  const tap = mode === 0 ? 112 : 232
  return <section className={'diagram '+className}><h3>动手看一眼：四线开尔文测量</h3>
    <Choices labels={['二线制','四线制']} selected={mode} change={setMode}/>
    <svg viewBox="0 0 360 160" role="img" aria-label="电流源经两段引线接到待测电阻，电压表测量两取样点之间的压降">
      <g className="wires"><path d="M48 63V35H141v-6h40v12h-40v-6 M181 35h90v31 M48 97v34h93v-6h40v12h-40v-6 M181 131h90v-30"/>
        <circle cx="48" cy="80" r="17"/><path d="M48 91V69l-4 6m4-6 4 6"/>
        <rect x="257" y="66" width="28" height="35"/>
        <path stroke="var(--primary)" d={`M${tap} 35v28 M${tap} 97v34`}/><circle cx={tap} cy="80" r="17"/>
      </g><text x={tap} y="85" textAnchor="middle">V</text><text x="143" y="19">R_wire</text><text x="291" y="88">DUT</text><text x="27" y="153">电流源</text>
    </svg>
    <p>DUT 示意值 0.1 Ω。{mode ? 'Sense 几乎不走电流，直接测 DUT 两端。' : '二线制把两段引线的压降也算进读数。'}</p>
    <Slider label="电流 I" display={(current*1000).toFixed(1)+' mA'} value={logI} min={-3} max={0} step={0.01} change={setI}/>
    <Slider label="单根引线电阻" display={(wire*1000).toFixed(1)+' mΩ'} value={wirePos} min={0} max={1} step={0.001} change={setWire}/>
    <output>真实 {(trueV*1000).toFixed(2)} mV · 实测 {(measured*1000).toFixed(2)} mV · <span style={{color:error>0.1?'var(--danger)':undefined}}>误差 {error.toFixed(2)}%</span></output>
  </section>
}
