import {useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Scope,Slider,Symbol,Wire,blue,clay,gray,useClock,volts} from './LabKit'

const VDD=3.3,VIH=0.7*VDD,RON=0.04,SAMPLE=8,SPAN=80
const MODES=['推挽','开漏']

export default function OpenDrainLab(){
  const [mode,setMode]=useState(1),[logic,setLogic]=useState(2),[rp,setRp]=useState(10),[cb,setCb]=useState(200)
  const time=useClock(logic)
  const open=mode===1
  // kΩ × pF = ns，/1000 换成 µs
  const tau=(open?rp:RON)*cb/1000,tauDown=RON*cb/1000
  const high=(t:number)=>logic===2?t%40>=20:logic===1
  const elapsed=(t:number)=>logic===2?t%20:t
  const output=(t:number)=>high(t)?VDD*(1-Math.exp(-elapsed(t)/tau)):VDD*Math.exp(-elapsed(t)/tauDown)
  const t=logic===2?time*8%40:time*8,v=output(t),on=high(t)
  const rise=tau*Math.log(9)
  const voh=VDD*(1-Math.exp(-SAMPLE/tau))
  const late=voh<VIH
  const nmosOn=!on,pmosOn=!open&&on
  const node=v>VIH
  // 电流动画：充电 VDD→上管→Cb；放电 Cb→NMOS→地；开漏输出低时 Rp 直通 NMOS
  const charge='M100 20V82H170V124',discharge='M170 124V82H100V136',through='M100 20V136'
  const feed=on?Math.min(4,(VDD-v)/(open?rp:RON)):0
  const sink=nmosOn?Math.min(4,v/RON):0
  return <div className="v-lab"><Circuit title={`${MODES[mode]}输出级：${open?'Rp 上拉':'PMOS 上管'}、NMOS 下管、负载电容 Cb 与 ATE 比较器探针`}>
    <Symbol type="vcc" x={100} y={14}/><Wire d="M100 20V30" color={blue}/>
    {open?<Symbol type="resistor" x={100} y={48}/>:<Symbol type="pmos" x={92} y={48}/>}
    <Wire d="M100 66V100" active={node}/><Wire d="M100 82H246" active={node}/><Wire d="M170 82V96" active={node}/>
    <Symbol type="nmos" x={94} y={118}/><Symbol type="gnd" x={100} y={142}/>
    <Symbol type="cap" x={170} y={110}/><Symbol type="gnd" x={170} y={130}/>
    <Wire d="M30 118H82" color={nmosOn?clay:gray}/>
    {!open&&<Wire d="M60 118V48H78" color={nmosOn?clay:gray}/>}
    <circle cx="100" cy="82" r="2.4" fill={node?blue:gray}/><circle cx="170" cy="82" r="2.4" fill={node?blue:gray}/>
    {!open&&<circle cx="60" cy="118" r="2.4" fill={gray}/>}
    <path d="M246 71l20 11 -20 11z" fill="var(--surface)" stroke={node?blue:gray} strokeWidth="1.5" strokeLinejoin="round"/>
    <Flow d={charge} current={feed}/>
    <Flow d={discharge} current={sink}/>
    {open&&nmosOn&&<Flow d={through} current={VDD/rp}/>}
    <text x="110" y="12">VDD 3.3 V</text>
    <text x="114" y="44">{open?'Rp':'PMOS'}</text><text x="114" y="60" fill={open?undefined:pmosOn?blue:gray}>{open?rp+' kΩ':pmosOn?'ON':'OFF'}</text>
    <text x="114" y="114">NMOS</text><text x="114" y="130" fill={nmosOn?clay:gray}>{nmosOn?'ON':'OFF'}</text>
    <text x="184" y="108">Cb</text><text x="184" y="124">{cb} pF</text>
    <text x="10" y="112">VIN</text><text x="244" y="108">ATE</text>
    <Bubble x={206} y={58} text={volts(v)} color={node?blue:gray}/></Circuit>
    <Scope label={`VIN 理想输入（暖灰） / VOUT（钢蓝） · 0–${SPAN} µs · 虚线 VOH、VOL 门限与上升沿后 ${SAMPLE} µs 采样点`} levels={[0.3,0.7]} marks={[(20+SAMPLE)/SPAN,(60+SAMPLE)/SPAN]} cursor={logic===2?t/SPAN:undefined}
      traces={[{token:'--ink-2',at:x=>high(x*SPAN)?1:0},{token:'--primary',at:x=>output(x*SPAN)/VDD}]}/>
    <span style={{color:late?clay:blue}}>{MODES[mode]} · τ {tau.toFixed(3)} µs · 上升时间 tr(10–90%) {rise<1?(rise*1000).toFixed(0)+' ns':rise.toFixed(2)+' µs'} · VOH（采样点 {SAMPLE} µs）{volts(voh)}{late?` < ${volts(VIH)}，采样迟到告警`:` ≥ ${volts(VIH)}，判定通过`}</span>
    <Choices label="驱动模式" items={MODES} value={mode} change={setMode}/><Choices label="逻辑输入" items={['0','1','方波脉冲']} value={logic} change={setLogic}/>
    <Slider label="上拉 Rp" min={1} max={47} step={1} value={rp} unit="kΩ" change={setRp}/><Slider label="负载 Cb" min={10} max={500} step={10} value={cb} unit="pF" change={setCb}/></div>
}
