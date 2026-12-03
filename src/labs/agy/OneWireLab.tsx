import {useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Junction,Scope,Slider,Symbol,Terminal,Wire,blue,clay,gray,useClock,volts} from './LabKit'

const VDD=3.3,VIH=0.7*VDD,VIL=0.3*VDD
const STAGES=['复位','存在','写 0','写 1','读']
type Low={from:number;to:number;host:boolean}

export default function OneWireLab(){
  const [stage,setStage]=useState(0),[rp,setRp]=useState(5),[cb,setCb]=useState(200)
  const time=useClock(stage)
  const tau=rp*cb/1000,slot=stage>=2
  const bit=Math.floor(time/4)%2
  const lows:Low[]=!slot?[{from:0,to:480,host:true},{from:510,to:630,host:false}]
    :stage===2?[{from:0,to:60,host:true}]
    :stage===3?[{from:0,to:15,host:true}]
    :[{from:0,to:2,host:true},...(bit?[]:[{from:1,to:30,host:false}])]
  const [w0,w1]=slot?[-10,80]:[-40,960],span=w1-w0
  const [s0,s1]=stage===0?[-40,520]:stage===1?[480,960]:[w0,w1]
  const t=s0+time*(s1-s0)/4%(s1-s0)
  function bus(us:number){
    const hit=lows.filter(l=>us>=l.from&&us<l.to)
    if(hit.length)return {v:0,host:hit.some(l=>l.host),slave:hit.some(l=>!l.host)}
    const last=Math.max(-Infinity,...lows.filter(l=>l.to<=us).map(l=>l.to))
    return {v:VDD*(1-Math.exp(-(us-last)/tau)),host:false,slave:false}
  }
  const {v,host,slave}=bus(t),high=v>=VIH
  const sample=slot?(stage===4?13:30):550,sv=bus(sample).v
  const x=(us:number)=>(us-w0)/span
  const box=slot?[0,60]:[0,480]
  const supply='M110 20V70'
  const what=slave?'GX1831 拉低':host?'主机拉低':t<0?'空闲，Rp 保持高':high?'释放，DQ 已回高':'释放，Rp 给 Cb 充电'
  const result=stage===0?'主机 480 µs 后释放':stage===1?`主机 550 µs 采样：${sv<VIL?'检测到存在脉冲':'无存在脉冲'}`
    :stage===2?`从机 30 µs 采样：${sv<VIL?'0':'误判 1'}`
    :stage===3?`从机 30 µs 采样：${sv>=VIH?'1':'误判 0（上升太慢）'}`
    :`从机回 ${bit} · 主机 13 µs 采样：${sv>=VIH?'1':'0'}${(sv>=VIH?1:0)!==bit?' 误判':''}`
  const bad=result.includes('误判')
  const ticks=slot?[{x:x(0),text:'0'},{x:x(15),text:'15 µs 采样'},{x:x(60),text:'60 µs 时隙'}]
    :[{x:x(0),text:'拉低 0'},{x:x(480),text:'释放 480'},{x:x(630),text:'存在止 630'}]
  return <div className="v-lab"><Circuit title="VDD 经 Rp 上拉 DQ，主机开漏 NMOS 与 GX1831 NMOS 共挂 DQ，带总线电容 Cb">
    <Symbol type="vcc" x={110} y={14}/><Wire d="M110 20V22 M110 58V70" color={blue}/><Symbol type="resistor" x={110} y={40}/>
    <Wire d="M60 70H240" color={high?blue:gray}/>
    <Wire d="M60 70V82 M60 118V128" color={host?blue:gray}/><Symbol type="nmos" x={54} y={100}/><Symbol type="gnd" x={60} y={134}/><Wire d="M24 100H42" color={host?clay:gray}/>
    <Wire d="M240 70V82 M240 118V128" color={slave?blue:gray}/><Symbol type="nmos" x={234} y={100}/><Symbol type="gnd" x={240} y={134}/><Wire d="M206 100H222" color={slave?clay:gray}/>
    <Wire d="M170 70V86 M170 114V122"/><Symbol type="cap" x={170} y={100}/><Symbol type="gnd" x={170} y={128}/>
    {host&&<Flow d={supply+'H60V128'} current={VDD/rp}/>}
    {slave&&<Flow d={supply+'H240V128'} current={VDD/rp}/>}
    {!host&&!slave&&<Flow d={supply+'H170V86'} current={(VDD-v)/rp}/>}
    <Junction x={110} y={70}/><Junction x={170} y={70}/><Terminal x={24} y={100}/><Terminal x={206} y={100}/>
    <text x="122" y="16">VDD 3.3 V</text><text x="120" y="38">Rp</text><text x="120" y="54">{rp} kΩ</text><text x="66" y="64">DQ</text>
    <text x="158" y="98" textAnchor="end">Cb</text><text x="158" y="114" textAnchor="end">{cb} pF</text>
    <text x="12" y="92" fill={host?clay:gray}>{host?'ON':'OFF'}</text><text x="192" y="92" fill={slave?clay:gray}>{slave?'ON':'OFF'}</text>
    <text x="22" y="164">ATE 主机</text><text x="212" y="164">GX1831</text>
    <Bubble x={205} y={46} text={'DQ '+volts(v)} color={high?blue:gray}/></Circuit>
    <Scope label={`DQ(t) · ${w0}–${w1} µs · 钢蓝 DQ / 灰框 ${slot?'60 µs 时隙':'480 µs 复位'} · 虚线 VIH、VIL、${slot?'15 µs 采样窗边界与采样点':'存在采样点'}`}
      levels={[VIL/VDD,VIH/VDD]} marks={slot?[x(15),x(sample)]:[x(sample)]} cursor={x(t)} ticks={ticks}
      traces={[{token:'--ink-3',at:p=>{const us=w0+p*span;return us>=box[0]&&us<=box[1]?1.08:-0.06}},{token:'--primary',at:p=>bus(w0+p*span).v/VDD}]}/>
    <span style={{color:bad?clay:blue}}>阶段 {STAGES[stage]} · {Math.round(t)} µs · {what} · DQ {high?'高':v<VIL?'低':'过渡'} {volts(v)} · τ {tau.toFixed(1)} µs · {result}</span>
    <Choices label="阶段" items={STAGES} value={stage} change={setStage}/>
    <Slider label="上拉 Rp" min={1} max={20} step={1} value={rp} unit="kΩ" change={setRp}/><Slider label="总线 Cb" min={10} max={1000} step={10} value={cb} unit="pF" change={setCb}/></div>
}
