import {useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Scope,Slider,Symbol,Wire,blue,clay,gray,volts} from './LabKit'

const RDUT=2,RIN=10e6,VMAX=8

export default function KelvinLab(){
  const [kelvin,setKelvin]=useState(0),[ma,setMa]=useState(500),[lead,setLead]=useState(0.25)
  const current=ma/1000,drop=current*lead,dut=current*RDUT
  const meas=(i:number)=>i*RDUT+(kelvin?0:2*i*lead)
  const vm=meas(current),error=vm-dut,pct=dut>0?error/dut*100:0
  const sx=kelvin?205:60
  const leadColor=kelvin?gray:clay
  const loop='M28 52V60H230V130H28'
  const isense=dut/RIN*1e9
  return <div className="v-lab"><Circuit title="ATE 恒流源经两根长引线驱动 DUT，Sense 探针可切换近端或焊盘">
    <Symbol type="vcc" x={28} y={14}/><Wire d="M28 20V28"/>
    <circle cx="28" cy="40" r="12" fill="var(--surface)" stroke={gray} strokeWidth="1.5"/><path d="M28 34V46m-4 -5l4 5 4 -5" fill="none" stroke={gray} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    <Wire d="M28 52V60H60 M205 60H230V77 M230 113V130H205 M60 130H28V136" color={blue}/>
    <Wire d="M60 60H97 M133 60H205 M205 130H133 M97 130H60" color={leadColor}/>
    <g transform="rotate(90 115 60)"><Symbol type="resistor" x={115} y={60}/></g>
    <g transform="rotate(90 115 130)"><Symbol type="resistor" x={115} y={130}/></g>
    <Symbol type="resistor" x={230} y={95}/><Symbol type="gnd" x={28} y={142}/>
    <Flow d={loop} current={current}/>
    <g strokeDasharray="4 3"><Wire d={`M145 85V82H${sx}V60 M145 105V108H${sx}V130`} color={kelvin?blue:gray}/></g>
    {[60,130].map(y=><circle key={y} cx={sx} cy={y} r="2.8" fill={kelvin?blue:clay}/>)}
    <circle cx="145" cy="95" r="10" fill="var(--surface)" stroke={kelvin?blue:gray} strokeWidth="1.5"/><text x="140.5" y="99.5">V</text>
    <text x="44" y="38">FI</text><text x="2" y="100">ATE</text><text x="48" y="52">近端</text><text x="190" y="52">焊盘</text>
    <text x="96" y="78">Rlead</text><text x="96" y="122">Rlead</text><text x="240" y="93">DUT</text><text x="240" y="109">{RDUT} Ω</text>
    <Bubble x={115} y={38} text={'Δ '+volts(drop)} color={leadColor}/><Bubble x={115} y={152} text={'Δ '+volts(drop)} color={leadColor}/>
    <Bubble x={265} y={40} text={volts(dut)} color={clay}/><Bubble x={100} y={95} text={volts(vm)} color={kelvin?blue:clay}/>
    {kelvin?<text x="160" y="158" fill={gray}>Isense≈{isense.toFixed(0)} nA</text>:null}
    </Circuit>
    <Scope shade label={`IF 扫描 0–2 A · V_meas 钢蓝 / V_DUT 赤陶橙 · 0–${VMAX} V · 虚线为当前 IF`} marks={[current/2]} traces={[{token:'--primary',at:x=>meas(x*2)/VMAX},{token:'--accent',at:x=>x*2*RDUT/VMAX}]}/>
    <span style={{color:kelvin?blue:clay}}>V_meas {volts(vm)} · V_DUT {volts(dut)} · 误差 ΔV {volts(error)}（{pct.toFixed(1)}%）{kelvin?' · Sense 几乎不取电流，引线压降不进读数':` · 2×IF×Rlead = 2×${ma} mA×${lead.toFixed(2)} Ω`}</span>
    <Choices label="接线方式" items={['二线（Sense 在板卡近端）','四线（Sense 在 DUT 焊盘）']} value={kelvin} change={setKelvin}/>
    <Slider label="Force 电流 IF" min={10} max={2000} step={10} value={ma} unit="mA" change={setMa}/><Slider label="单程线阻 Rlead" min={.05} max={1} step={.05} value={lead} unit="Ω" change={setLead}/></div>
}
