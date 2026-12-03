import {useState} from 'react'
import {Flow,Scope,Symbol,Terminal,blue,clay,gray,ink,paper,steel,useClock,wireGray} from './LabKit'

const orange = 'var(--warning)', red = 'var(--danger)'
const rows = [
  {k:'K1',src:'FPVI',pin:'VIN',y:40},
  {k:'K2',src:'FOVI',pin:'VOUT',y:92},
  {k:'K3',src:'GND',pin:'EN',y:144},
]
const SETTLE = 8, T0 = 2, SPAN = 20

// 继电器符号：线圈（方框+斜线）与触点（两固定端+动片），风格与 LabKit Symbol 一致
type RelayPart = 'coil'|'open'|'closed'
const RELAY: Record<RelayPart,string> = {
  coil: 'M-18 0h6M-12 -5h24v10h-24zM-12 5l24 -10M12 0h6',
  open: 'M-20 0a3 3 0 1 0 0 .01M20 0a3 3 0 1 0 0 .01M-17 0L16 -13',
  closed: 'M-20 0a3 3 0 1 0 0 .01M20 0a3 3 0 1 0 0 .01M-17 0H17',
}
function RelaySymbol({type,x,y,color=ink,width=2}: {type:RelayPart;x:number;y:number;color?:string;width?:number}) {
  return <path d={RELAY[type]} transform={`translate(${x} ${y})`} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"/>
}

export default function CbitLab(){
  const [closed,setClosed]=useState([false,false,false])
  const [last,setLast]=useState<{i:number;on:boolean;n:number}>({i:-1,on:false,n:0})
  const time=useClock(last.n)
  const clash=closed[0]&&closed[2]
  const count=closed.filter(Boolean).length
  const ohm=(count*0.15).toFixed(2)
  const set=(next:boolean[],i:number)=>{setClosed(next);setLast(l=>({i,on:next[i],n:l.n+1}))}
  const toggle=(i:number)=>set(closed.map((v,j)=>j===i?!v:v),i)
  const demo=()=>set([true,closed[1],true],2)

  // 切换瞬间（T0）后的通路电压/电流，横轴 0–20 ms，8 ms 内完成触点弹跳与建立
  const shortAfter=last.i>=0&&clash&&last.on
  const bounce=(t:number)=>t<3?Math.sin(t*9)>-0.2:true
  const vAt=(x:number)=>{
    const t=x*SPAN-T0
    if(last.i<0)return 0
    if(t<0)return last.on?0:1
    if(!last.on)return Math.exp(-t/0.4)
    if(shortAfter)return bounce(t)?0.35*(1-Math.exp(-t/0.3)):0
    return bounce(t)?1-Math.exp(-t/1.6):0
  }
  const iAt=(x:number)=>{
    const t=x*SPAN-T0
    if(last.i<0||t<0)return last.i>=0&&!last.on?0.25:0
    if(!last.on)return 0.25*Math.exp(-t/0.3)
    if(shortAfter)return bounce(t)?Math.min(0.95,0.95*(1-Math.exp(-t/0.2))):0
    return bounce(t)?0.25+0.6*Math.exp(-t/0.8):0
  }
  const cursor=last.i<0?undefined:Math.min(1,time/2.4)
  const relay=last.i<0?'—':rows[last.i].k+(last.on?' 闭合':' 断开')

  return <div className="v-lab"><svg className="lab-circuit" viewBox="0 0 300 180" role="img" aria-label="CBIT 继电器把 FPVI、FOVI、GND 接到 DUT 的 VIN、VOUT、EN">
    <rect x="222" y="24" width="64" height="140" rx="6" fill={paper} stroke={ink} strokeWidth="2"/><text x="254" y="176" textAnchor="middle">DUT</text>
    {rows.map((r,i)=>{
      const on=closed[i],bad=clash&&i!==1
      const color=bad?red:on?steel:wireGray,width=on?2.8:1.8
      const wires=`M62 ${r.y}H112 M152 ${r.y}H222`
      return <g key={r.k}>
        {r.src==='GND'
          ?<><Symbol type="gnd" x={40} y={r.y+6}/><text x="40" y={r.y-6} textAnchor="middle" fill={bad?red:undefined}>GND</text><path d={`M40 ${r.y+6}V${r.y}H62`} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"/></>
          :<><rect x="10" y={r.y-11} width="52" height="22" rx="4" fill={paper} stroke={bad?red:ink} strokeWidth="2"/><text x="36" y={r.y+4} textAnchor="middle" fill={bad?red:undefined}>{r.src}</text></>}
        <path d={wires} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" style={on&&!bad?{filter:'drop-shadow(0 0 2.5px rgba(61,110,138,.35))'}:undefined}/>
        <RelaySymbol type={on?'closed':'open'} x={132} y={r.y} color={on||bad?color:ink} width={on?2.8:2}/>
        <RelaySymbol type="coil" x={132} y={r.y+20} color={on?steel:ink}/>
        <path d={`M132 ${r.y+15}V${on?r.y+2:r.y-5}`} fill="none" stroke={gray} strokeWidth="1" strokeDasharray="2 2"/>
        <text x="96" y={r.y+24} textAnchor="middle" fill={bad?red:undefined}>{r.k}</text>
        <Terminal x={222} y={r.y}/><text x="230" y={r.y+4} fill={bad?red:undefined}>{r.pin}</text>
        {on&&<Flow d={r.src==='GND'?`M222 ${r.y}H62`:`M62 ${r.y}H222`} current={bad?2:1}/>}
      </g>
    })}
    {clash&&<path d={`M210 ${rows[0].y}V${rows[2].y}`} fill="none" stroke={red} strokeWidth="1.5" strokeDasharray="4 3"/>}
    {clash&&<g><rect x="76" y="2" width="128" height="22" rx="5" fill="#FDFAF5" stroke={orange}/><text x="140" y="17" textAnchor="middle" fill={orange}>互斥：源与地短接</text></g>}
  </svg>
    <Scope label={`切换瞬间通路电压（钢蓝）/ 电流（陶土） · 0–20 ms · 虚线：切换点与 8 ms 建立 · ${relay}`} levels={[0.9]} marks={[T0/SPAN,(T0+SETTLE)/SPAN]} cursor={cursor} traces={[{token:'--primary',at:vAt},{token:'--accent',at:iAt}]}/>
    <span style={{color:clash?orange:blue}}>通路电阻 {ohm} Ω（{count} × 0.15 Ω） · 接通建立时间 {SETTLE} ms{clash?' · 互斥：源与地短接':''}</span>
    <div role="group" aria-label="继电器"><strong>继电器</strong><div className="lab-options">{rows.map((r,i)=><button type="button" key={r.k} aria-pressed={closed[i]} onClick={()=>toggle(i)}>{r.k} {r.src}→{r.pin} · {closed[i]?'闭合':'断开'}</button>)}</div></div>
    <div role="group" aria-label="互斥演示"><strong>互斥演示</strong><div className="lab-options"><button type="button" aria-pressed={clash} onClick={demo} style={clash?{background:clay,borderColor:clay}:undefined}>同时闭合 K1 与 K3</button></div></div>
  </div>
}
