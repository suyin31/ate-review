import {useState} from 'react'
import {Bubble,Circuit,Flow,gray} from './LabKit'

const steel = 'steelblue', orange = '#d9731a', red = 'var(--danger)'
const relays = [
  {k:'K1',src:'FPVI',pin:'VIN',y:40},
  {k:'K2',src:'FOVI',pin:'VOUT',y:90},
  {k:'K3',src:'GND',pin:'EN',y:140},
]

export default function CbitLab(){
  const [closed,setClosed]=useState([false,false,false])
  const toggle=(i:number)=>setClosed(c=>c.map((v,j)=>j===i?!v:v))
  const clash=closed[0]&&closed[2]
  const count=closed.filter(Boolean).length
  const ohm=(count*0.15).toFixed(2)
  return <div className="v-lab"><Circuit title="CBIT 继电器把 ATE 资源接到 DUT 引脚">
    <rect x="210" y="20" width="60" height="140" rx="6" fill="none" stroke={gray} strokeWidth="2"/><text x="226" y="174">DUT</text>
    {relays.map((r,i)=>{
      const on=closed[i],bad=clash&&i!==1
      const color=bad?red:on?steel:gray,width=on?4:1.5
      const left=`M66 ${r.y}H120`,right=`M150 ${r.y}H210`
      const blade=on?`M120 ${r.y}H150`:`M120 ${r.y}L146 ${r.y-14}`
      return <g key={r.k}>
        <rect x="14" y={r.y-11} width="52" height="22" rx="4" fill="none" stroke={color} strokeWidth="1.5"/>
        <text x="40" y={r.y+4} textAnchor="middle" fill={bad?red:undefined}>{r.src}</text>
        <path d={left+' '+right+' '+blade} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round"/>
        <circle cx="120" cy={r.y} r="3" fill={color}/><circle cx="150" cy={r.y} r="3" fill={color}/>
        <text x="135" y={r.y+18} textAnchor="middle" fill={bad?red:undefined}>{r.k}</text>
        <text x="216" y={r.y+4} fill={bad?red:undefined}>{r.pin}</text>
        {on&&<Flow d={`M66 ${r.y}H210`} current={1}/>}
      </g>
    })}
    {clash&&<Bubble x={150} y={12} text="互斥：源与地短接" color={orange}/>}
  </Circuit>
    <span>通路电阻 {ohm} Ω（{count} × 0.15 Ω） · 接通时间 8 ms</span>
    {clash&&<strong style={{color:orange}}>互斥：源与地短接</strong>}
    <div role="group" aria-label="继电器"><strong>继电器</strong><div className="lab-options">{relays.map((r,i)=><button type="button" key={r.k} aria-pressed={closed[i]} onClick={()=>toggle(i)}>{r.k} {r.src}→{r.pin} · {closed[i]?'闭合':'断开'}</button>)}</div></div>
  </div>
}
