import {useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Scope,Slider,Wire,blue,clay,gray,useClock,volts} from './LabKit'

export default function ViQuadrantLab(){
  const [mode,setMode]=useState(0),[force,setForce]=useState(-0.2),[fault,setFault]=useState(0)
  const vdd=3.3,vc=2
  const fv=force+1.5
  let v=0,i=0,clamp=false
  if(mode===0){
    if(fault===2){v=0;i=force}
    else if(fault===1){
      clamp=Math.abs(force)>0.001
      v=force>0.001?vc:force<-0.001?-vc:0
      i=0
    }else{
      const drop=0.45+0.2*Math.min(1,Math.abs(force)/2)
      if(force<-0.001){v=-drop;i=force}
      else if(force>0.001){
        const raw=vdd+drop
        if(raw>=vc){v=vc;i=0;clamp=true}else{v=raw;i=force}
      }
    }
  }else{
    if(fault===2){
      i=Math.max(-2,Math.min(2,fv*10))
      clamp=Math.abs(i)>=2
      v=clamp?i/10:fv
    }else if(fault===1){
      v=fv;i=0
    }else{
      v=fv
      if(fv<-0.45){i=Math.max(-2,(fv+0.45)*5);clamp=i<=-2;if(clamp)v=-0.45+i/5}
      else if(fv>vdd+0.45){i=Math.min(2,(fv-vdd-0.45)*5);clamp=i>=2;if(clamp)v=vdd+0.45+i/5}
      else i=fv*0.002
    }
  }
  const quad=v>=0&&i>=0?'I (源出)':v<0&&i>=0?'II':v<0&&i<0?'III (负压抽流)':'IV (吸流)'
  const time=useClock(`${mode}-${force}-${fault}`)
  const t=time*25%100
  const vAt=(us:number)=>{
    if(us<15)return 0
    const tau=fault===1&&mode===0?14:6
    return v*(1-Math.exp(-(us-15)/tau))
  }
  const norm=(val:number)=>(val+2.5)/6.5
  const flowD=fault===2
    ?(i>=0?'M58 96H165V152':'M165 152V96H58')
    :i<-0.01?'M216 156V96H58':i>0.01?'M58 96H216V24':''
  const diodeUp='M216 74l-9 14h18z M207 74h18'
  const diodeDn='M216 118l-9 14h18z M207 118h18'
  const pass=mode===0&&force<0&&v>=-0.9&&v<=-0.2
  const pinColor=clamp?clay:fault===2?gray:blue
  return <div className="v-lab">
    <Circuit title="ATE FPVI 四象限源测单元与 DUT 引脚 ESD 保护二极管">
      <Wire d="M40 96V64m0 64v32m-10 0h20 M58 96H216" color={clamp?clay:blue}/>
      <circle cx="40" cy="96" r="18" fill="var(--surface)" stroke={clamp?clay:blue} strokeWidth="2"/>
      <text x="24" y="100">FPVI</text>
      <rect x="184" y="16" width="104" height="148" rx="8" fill="none" stroke={gray} strokeDasharray="4 3"/>
      <Wire d="M204 24h24 M216 24V74 M216 88V118 M216 132V156m-10 0h20"/>
      <Wire d={diodeUp+' '+diodeDn} color={blue}/>
      {fault===1&&<g stroke={clay} strokeWidth="2"><path d="M134 89l12 14M146 89l-12 14"/></g>}
      {fault===2&&<Wire d="M165 96V152m-10 0h20" color={clay}/>}
      {flowD&&<Flow d={flowD} current={Math.min(3,Math.max(0.25,Math.abs(i)*1.5))}/>}
      <text x="234" y="32">VDD 3.3V</text>
      <text x="234" y="85">D_VDD</text>
      <text x="234" y="130">D_GND</text>
      <text x="236" y="156">GND</text>
      <text x="192" y="100">PIN</text>
      <Bubble x={115} y={62} text={'Vpin '+volts(v)} color={pinColor}/>
      {clamp&&<Bubble x={115} y={132} text={mode===0?`Clamp ±${vc}V`:'Clamp ±2mA'} color={clay}/>}
    </Circuit>
    <Scope
      label={`Vpin(t) · -2.5～+4.0 V · 虚线为 0 V 与 ±${vc} V 钳位边界`}
      levels={[norm(-vc),norm(0),norm(vc)]}
      marks={[0.15]}
      cursor={t/100}
      ticks={[{x:0,text:'0 µs'},{x:0.15,text:'Force'},{x:0.78,text:volts(v)}]}
      traces={[{token:clamp?'--accent':'--primary',at:x=>Math.max(0,Math.min(1,norm(vAt(x*100))))}]}
    />
    <span style={{color:clamp?clay:blue}}>
      {mode===0?`FIMV 施流 ${force.toFixed(2)} mA`:`FVMI 施压 ${volts(fv)}`} · 实测 {volts(v)} / {i.toFixed(2)} mA · 象限 {quad} · {clamp?'Clamp 钳位饱和':fault===2?'对地短路 (≈0 V)':pass?'OS 通路合格 (-0.9～-0.2 V)':'未触发钳位'}
    </span>
    <Choices label="源测模式" items={['FIMV','FVMI']} value={mode} change={setMode}/>
    <Slider label="Force 电流" min={-2} max={2} step={0.1} value={force} unit="mA" change={setForce}/>
    <Choices label="引脚故障" items={['正常','开路','对地短路']} value={fault} change={setFault}/>
  </div>
}
