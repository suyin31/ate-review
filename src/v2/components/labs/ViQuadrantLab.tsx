import {useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Junction,Scope,Slider,Symbol as Sym,Wire,blue,clay,gray,ink,paper,useClock,volts} from './LabKit'

/* 电路坐标（viewBox 300×180）：主线 y=96；FPVI x=40；板卡钳位 x=96；PIN x=160；DUT 内节点 x=210
   OS 测试约定：DUT 电源接地（VDD=0 V），电流正方向 = 板卡流入引脚 */
const VC=2, ICLAMP=2
const vf=(mA:number)=>0.65+0.05*Math.log10(Math.max(1e-3,mA))   // 1 mA → 0.65 V
const fmt=(n:number)=>(n>=0?'+':'−')+Math.abs(n).toFixed(2)

/* ESD 二极管：阳极在下、阴极在上（两只都指向 VDD 方向） */
function Diode({x,y,on}:{x:number;y:number;on:boolean}){
  const c=on?blue:ink
  return <g transform={`translate(${x} ${y})`} stroke={c} strokeWidth="2" strokeLinejoin="round">
    <path d="M-8 7h16l-8 -14z" fill={paper}/>
    {on&&<path d="M-8 7h16l-8 -14z" fill={blue} fillOpacity={.25}/>}
    <path d="M-8 -7h16M0 -16v9M0 7v9" fill="none"/>
  </g>
}
/* 板卡钳位：背靠背齐纳 */
function Clamp({x,y,on}:{x:number;y:number;on:boolean}){
  const c=on?clay:ink
  return <g transform={`translate(${x} ${y})`} stroke={c} strokeWidth="2" fill="none" strokeLinejoin="round" strokeLinecap="round">
    <path d="M0 -14v4M-6 -10h12l-6 9z M-6 -1h12M-6 -1l-2 -2M6 -1l2 2"/>
    <path d="M-6 10h12l-6 -9z M0 10v4"/>
  </g>
}

function solve(mode:number,force:number,fault:number){
  let v=0,i=0,clamp=false
  if(mode===0){                                   // FIMV：施流测压
    i=force
    if(fault===2)v=0
    else if(fault===1){i=0;clamp=Math.abs(force)>0.001;v=force>0.001?VC:force<-0.001?-VC:0}
    else if(Math.abs(force)>0.001)v=Math.sign(force)*vf(Math.abs(force))
  }else{                                          // FVMI：施压测流
    v=force
    if(fault===1)i=0
    else if(fault===2){i=Math.max(-ICLAMP,Math.min(ICLAMP,force/0.01));clamp=Math.abs(i)>=ICLAMP;v=clamp?Math.sign(force)*ICLAMP*0.01:force}
    else{
      const raw=Math.sign(force)*10**((Math.abs(force)-0.65)/0.05)
      i=Math.abs(raw)<0.005?0:raw
      if(Math.abs(i)>=ICLAMP){i=Math.sign(i)*ICLAMP;clamp=true;v=Math.sign(force)*vf(ICLAMP)}
    }
  }
  return {v,i,clamp}
}
function quadrant(v:number,i:number){
  const zv=Math.abs(v)<0.005, zi=Math.abs(i)<0.005
  if(zv&&zi)return '原点'
  if(zi)return 'V 轴（I=0）'
  if(zv)return 'I 轴（V=0）'
  return v>0?(i>0?'I（V+ I+）':'IV（V+ I−）'):(i>0?'II（V− I+）':'III（V− I−）')
}

export default function ViQuadrantLab(){
  const [mode,setMode]=useState(0),[force,setForce]=useState(-1),[fault,setFault]=useState(0)
  const {v,i,clamp}=solve(mode,force,fault)
  const time=useClock(`${mode}-${force}-${fault}`)
  const cursor=time*25%100/100
  const dGnd=fault===0&&i<-0.005, dVdd=fault===0&&i>0.005
  const flowD=Math.abs(i)<0.005?''
    :fault===2?(i>0?'M62 96H160V158':'M160 158V96H62')
    :i<0?'M210 158V96H62':'M62 96H210V26'
  const pinColor=clamp?clay:fault===2?gray:blue
  const pass=fault===0&&i<-0.005&&v>=-0.9&&v<=-0.2
  const vAt=(us:number)=>{
    if(us<15)return 0
    const dt=us-15
    if(mode===0&&fault===1)return Math.sign(v)*Math.min(VC,Math.abs(force)*dt/8)   // 寄生电容线性充电直至撞钳位
    return v*(1-Math.exp(-dt/4))
  }
  const norm=(val:number)=>(val+2.5)/5
  const status=clamp?(mode===0?`Clamp ${fmt(v)} V 电压钳位`:`Clamp ±${ICLAMP} mA 电流钳位`):'未钳位'
  return <div className="v-lab">
    <Circuit title="FPVI 源测单元、板卡钳位、DUT 引脚与两只 ESD 二极管">
      {/* 主通路 */}
      <Wire d="M62 96H154" active={Math.abs(i)>0.005}/>
      <Wire d="M166 96H210" active={fault!==1&&fault!==2&&Math.abs(i)>0.005}/>
      <Wire d="M210 26V50M210 82V112M210 144V160"/>
      <Wire d="M96 96V110M96 124V136" color={clamp?clay:gray}/>
      <Junction x={210} y={96}/><Junction x={96} y={96} color={clamp?clay:undefined}/>
      {/* 元件 */}
      <g transform="translate(40 96) scale(1.25)"><Sym type="opamp" x={0} y={0}/></g>
      <Sym type="gnd" x={22} y={128}/><Wire d="M22 106V122"/>
      <Clamp x={96} y={124} on={clamp}/><Sym type="gnd" x={96} y={146}/>
      <rect x="154" y="90" width="12" height="12" rx="2" fill={pinColor} fillOpacity=".2" stroke={pinColor} strokeWidth="1.5"/>
      <rect x="176" y="10" width="118" height="164" rx="8" fill="none" stroke={gray} strokeDasharray="4 3"/>
      <Diode x={210} y={66} on={dVdd}/>
      <Diode x={210} y={128} on={dGnd}/>
      <Sym type="vcc" x={210} y={22}/><Sym type="gnd" x={210} y={166}/>
      {fault===1&&<path d="M180 89l12 14M192 89l-12 14" stroke={clay} strokeWidth="2"/>}
      {fault===2&&<><Wire d="M160 102V160" color={clay}/><Sym type="gnd" x={160} y={166}/></>}
      {flowD&&<Flow d={flowD} current={Math.min(3,Math.max(0.3,Math.abs(i)*1.5))}/>}
      {/* 标注 */}
      <text x="22" y="70" fontSize="11" fill={gray}>FPVI</text>
      <text x="108" y="128" fontSize="10" fill={clamp?clay:gray}>±{VC}V</text>
      <text x="148" y="84" fontSize="11" fill={gray}>PIN</text>
      <text x="220" y="26" fontSize="11" fill={gray}>VDD 0V</text>
      <text x="222" y="70" fontSize="11" fill={dVdd?blue:gray}>D_VDD</text>
      <text x="222" y="132" fontSize="11" fill={dGnd?blue:gray}>D_GND</text>
      <text x="288" y="168" fontSize="10" textAnchor="end" fill={gray}>DUT</text>
      {fault===2&&<text x="168" y="150" fontSize="10" fill={clay}>短路</text>}
      {fault===1&&<text x="178" y="116" fontSize="10" fill={clay}>开路</text>}
      <Bubble x={112} y={64} text={'Vpin '+volts(v)} color={pinColor}/>
      {clamp&&<Bubble x={48} y={162} text="Clamp" color={clay}/>}
    </Circuit>
    <Scope
      label="Vpin(t) · −2.5～+2.5 V · 虚线为 ±2 V 钳位、0 V 与 −0.65 V"
      levels={[norm(-VC),norm(-0.65),norm(0),norm(VC)]}
      marks={[0.15]}
      cursor={cursor}
      ticks={[{x:0,text:'0 µs'},{x:0.15,text:'Force'},{x:0.8,text:volts(v)}]}
      traces={[{token:clamp?'--accent':'--primary',at:x=>Math.max(0,Math.min(1,norm(vAt(x*100))))}]}
    />
    <span style={{color:clamp?clay:blue}}>
      {mode===0?`FIMV 施流 ${fmt(force)} mA`:`FVMI 施压 ${fmt(force)} V`} · 实测 {volts(v)} / {i.toFixed(2)} mA · 象限 {quadrant(v,i)} · {status}
      {fault===2?' · 对地短路 ≈0 V':pass?' · OS 合格（−0.9～−0.2 V）':''}
    </span>
    <Choices label="源测模式" items={['FIMV','FVMI']} value={mode} change={setMode}/>
    <Slider label={mode===0?'Force 电流':'Force 电压'} min={-2} max={2} step={0.1} value={force} unit={mode===0?'mA':'V'} change={setForce}/>
    <Choices label="引脚故障" items={['正常','开路','对地短路']} value={fault} change={setFault}/>
  </div>
}
