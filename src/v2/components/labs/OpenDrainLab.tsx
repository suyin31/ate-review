import {useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Scope,Slider,Wire,blue,clay,gray,useClock,volts} from './LabKit'

export default function OpenDrainLab(){
  const [mode,setMode]=useState(1),[logic,setLogic]=useState(2),[rp,setRp]=useState(10),[cp,setCp]=useState(200)
  const time=useClock(logic)
  const tau=(mode?rp:0.04)*cp/1000
  const phase=time*8%40
  const high=(t:number)=>logic===2?t%40>=20:logic===1
  const elapsed=(t:number)=>logic===2?t%20:t
  const output=(t:number)=>high(t)?3.3*(1-Math.exp(-elapsed(t)/tau)):3.3*Math.exp(-elapsed(t)/(0.04*cp/1000))
  const t=logic===2?phase:time*8,v=output(t),on=high(t)
  const upper=mode?'M95 20V35l-5 4 10 6 -10 6 10 6 -5 4V83':'M95 20V40M95 40h-5v22h5v21'
  const feed=mode?(3.3-v)/rp:on?(3.3-v)/0.04:0
  const charge=upper+'H175V110'
  const late=high(t)&&3.3*(1-Math.exp(-8/tau))<2.31
  return <div className="v-lab"><Circuit title="驱动级、输出电容和 ATE 比较器">
    <Wire d={upper} color={blue}/><Wire d="M95 83H230l0 -11 24 11 -24 11v-11 M175 83v27m-12 0h24m-24 6h24m-12 0v32m-10 0h20 M95 83v24h-5v20h5v21m-10 0h20 M83 105v24m-28 -12h28"/>
    {!mode&&<Wire d="M80 39v24m-20 -12h16"/>}
    <Flow d={on?charge:upper+'V107h-5v20h5v21'} current={on?feed:mode?feed:0}/>
    {!on&&<Flow d="M175 110V83H95V148" current={v/0.04}/>}
    <text x="66" y="15">VDD 3.3 V</text><text x="106" y="54">{mode?'Rp':'PMOS'}</text><text x="14" y="121">VIN</text><text x="96" y="139">NMOS</text><text x="190" y="121">Cp</text><text x="241" y="65">ATE</text>
    <Bubble x={194} y={54} text={volts(v)} color={v>2.31?blue:gray}/></Circuit>
    <Scope label="VIN 理想输入（暖灰） / VOUT（钢蓝） · 0–80 µs · 虚线 VOH、VOL 与采样点" levels={[0.3,0.7]} marks={[28/80,68/80]} cursor={logic===2?phase/80:undefined} traces={[{token:'--ink-2',at:x=>high(x*80)?1:0},{token:'--primary',at:x=>output(x*80)/3.3}]}/>
    <span style={{color:late?clay:blue}}>τ {tau.toFixed(3)} µs · {late?'采样迟到告警':'上升沿后 8 µs 采样'}</span>
    <Choices label="驱动模式" items={['推挽','开漏']} value={mode} change={setMode}/><Choices label="逻辑输入" items={['0','1','方波脉冲']} value={logic} change={setLogic}/>
    <Slider label="上拉 Rp" min={1} max={47} step={1} value={rp} unit="kΩ" change={setRp}/><Slider label="寄生 Cp" min={10} max={500} step={10} value={cp} unit="pF" change={setCp}/></div>
}
