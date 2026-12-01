import {useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Scope,Slider,Wire,clay,volts} from './LabKit'
export default function KelvinLab(){
  const [remote,setRemote]=useState(1),[ma,setMa]=useState(500),[lead,setLead]=useState(0.25),[fault,setFault]=useState(0)
  const current=ma/1000,source=fault?6:5,drop=current*lead,dut=source-2*drop
  const sense=remote?225:63
  const loop='M42 50H113l4 -5 6 10 6 -10 6 10 4 -5H249V80l-5 4 10 6 -10 6 10 6 -5 4V140H139l-4 -5 -6 10 -6 -10 -6 10 -4 -5H42'
  const actual=(x:number)=>source-2*drop*(x>.23&&x<.78?1:.2)
  return <div className="v-lab"><Circuit title="Force 回路与可切换测点的高阻电压表"><Wire d={loop} color={clay}/><Wire d="M42 50V78m0 34v28"/><circle cx="42" cy="95" r="17" fill="var(--surface)" stroke="var(--primary)"/><text x="34" y="100">VI</text>
    <g strokeDasharray="4 3"><Wire d={`M${sense} 50V76H${fault?116:132} M${sense} 140V115H143V106`}/></g><text x="130" y="91">V</text><Flow d={loop} current={current}/><text x="105" y="41">Rlead</text><text x="205" y="99">DUT</text>
    <Bubble x={82} y={18} text={'Δ '+volts(drop)} color={clay}/><Bubble x={235} y={24} text={volts(dut)}/><Bubble x={141} y={162} text={fault?'Sense OPEN':volts(remote?dut:source)}/></Circuit>
    <Scope shade label="负载阶跃 · VMeas 钢蓝 / VDUT 赤陶橙 · 0–6 V" marks={[.23,.78]} traces={[{token:'--accent',at:x=>actual(x)/6},...fault?[]:[{token:'--primary',at:(x:number)=>(remote?actual(x):source)/6}]]}/>
    <span>{fault?'反馈开路 · Force 输出钳位在 6 V':`近端与焊盘相差 ${volts(2*drop)}`}</span>
    <Choices label="Sense 测点" items={['二线近端 Sense','四线远端 Kelvin']} value={remote} change={setRemote}/><Slider label="Force 电流 IF" min={10} max={2000} step={10} value={ma} unit="mA" change={setMa}/><Slider label="单程线阻 Rlead" min={.05} max={1} step={.05} value={lead} unit="Ω" change={setLead}/><Choices label="Sense 故障" items={['正常','Sense 开路']} value={fault} change={setFault}/></div>
}
