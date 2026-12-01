import {useEffect,useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Junction,Scope,Slider,Symbol as Sym,Terminal,Wire,blue,clay,gray,ink,paper,volts} from './LabKit'

function point(vin:number,en:number,load:number,awake:boolean){
  const on=Boolean(en)&&(vin>=1.94||(awake&&vin>=1.78))
  const limit=load>300, delivered=limit?300-(load-300):load
  const drop=.25+.05*delivered/300
  const out=on?Math.min(3.3,Math.max(0,vin-drop))*(limit?delivered/load:1):0
  const iq=on?0.05+0.18*Math.exp(-((vin-3.3-drop)**2)/.12):0
  return {vin,out,on,iq,delivered:on?delivered:0,region:!on?'关断':limit?'限流折返':out<3.3?'压差区':'稳压 CV'}
}

/* 电路坐标（viewBox 300×180）：主轨 y=50；PMOS 横置于 x=102–138；COUT x=200；ILOAD x=255 */
const RAIL='M28 84V50H102M138 50H255V77M200 50V81'
const FLOW='M28 84V50H255V113'

export default function LdoDropoutLab(){
  const [en,setEn]=useState(1),[load,setLoad]=useState(100),[auto,setAuto]=useState(0)
  const [vin,setVin]=useState(3.8),[history,setHistory]=useState(()=>[point(3.8,1,100,false)])
  useEffect(()=>{
    if(!auto)return
    const start=performance.now()
    const tick=()=>setVin(Math.round((5.5-Math.abs((performance.now()-start)/1000%11-5.5))*100)/100)
    tick();const id=setInterval(tick,80);return ()=>clearInterval(id)
  },[auto])
  useEffect(()=>{setHistory(h=>[...h.slice(-139),point(vin,en,load,h[h.length-1].on)])},[vin,en,load])
  const p=history[history.length-1],color=p.region==='稳压 CV'?blue:p.on?clay:gray
  const uvlo=Boolean(en)&&!p.on
  const sample=(x:number)=>history[Math.round(x*(history.length-1))]
  const manual=(v:number)=>{setAuto(0);setVin(Math.min(5.5,Math.max(0,Math.round(v*100)/100)))}
  return <div className="v-lab">
    <Circuit title="LDO 调整管、UVLO、输出电容与负载">
      {/* 主通路：VIN → PMOS → VOUT → COUT / ILOAD，常亮 */}
      <Wire d={RAIL} active/>
      <Flow d={FLOW} current={p.delivered/100}/>
      <Junction x={200} y={50}/><Junction x={170} y={50}/>
      {/* 栅极驱动与反馈 */}
      <Wire d="M120 124V72" active={p.on}/>
      <Wire d="M170 50V160H76V132h12" active={p.on}/>
      <Wire d="M64 116h24"/><Terminal x={64} y={116}/>
      <Wire d="M97 134v10" active={Boolean(en)}/>
      {/* 元件 */}
      <path d="M17 95a11 11 0 1 0 22 0a11 11 0 1 0 -22 0M28 88v6M25 91h6M25 100h6" fill={paper} stroke={ink} strokeWidth="2" strokeLinecap="round"/>
      <Sym type="gnd" x={28} y={112}/>
      <g transform="translate(120 58) rotate(-90)"><Sym type="pmos" x={0} y={0}/></g>
      <Sym type="opamp" x={102} y={124}/>
      <Sym type="cap" x={200} y={95}/><Sym type="gnd" x={200} y={115}/>
      <Sym type="resistor" x={255} y={95}/><Sym type="gnd" x={255} y={119}/>
      {/* 标注（CSS 实际按 13px 等宽渲染，≈7.8 单位/字符）：UVLO 在栅极左上、EN 在运放下方、REF 在输入线下方与 VIN 错开、COUT/ILOAD 在各自地符号下 ≥6 单位 */}
      <text x="44" y="99" fontSize="11" fill={gray}>VIN</text>
      <text x="132" y="86" fontSize="11" fill={gray}>PMOS</text>
      <text x="44" y="133" fontSize="11" fill={gray}>REF</text>
      <text x="104" y="151" fontSize="11" fill={en?blue:gray}>EN</text>
      <text x="200" y="143" fontSize="11" textAnchor="middle" fill={gray}>COUT</text>
      <text x="255" y="143" fontSize="11" textAnchor="middle" fill={gray}>ILOAD</text>
      <text x="255" y="157" fontSize="10" textAnchor="middle" fill={gray}>{load} mA</text>
      <text x="222" y="174" fontSize="11" textAnchor="middle" fill={color}>{p.region}</text>
      {uvlo&&<text x="104" y="84" fontSize="10" fontWeight="600" textAnchor="end" fill={clay}>UVLO</text>}
      <Bubble x={56} y={26} text={volts(p.vin)}/>
      <Bubble x={228} y={26} text={volts(p.out)} color={color}/>
    </Circuit>
    <div style={{marginTop:12}}>
      <Scope label="VIN / VOUT / IQ" levels={[.3]} marks={history.flatMap((v,i)=>i&&v.on!==history[i-1].on?[i/(history.length-1)]:[])} traces={[{token:'--ink-2',at:x=>.35+.65*sample(x).vin/5.5},{token:'--primary',at:x=>.35+.65*sample(x).out/5.5},{token:'--accent',at:x=>sample(x).iq}]}/>
    </div>
    <span style={{color}}>压差 {volts(vin-p.out)} · 耗散 {((vin-p.out)*p.delivered).toFixed(0)} mW · IQ {p.iq.toFixed(3)} mA</span>
    <Choices label="输入扫描" items={['手动','自动三角波硬扫']} value={auto} change={setAuto}/><Slider label="输入 VIN" min={0} max={5.5} step={.05} value={vin} change={manual} unit="V"/>
    <div className="lab-options">{[-.05,.05].map(d=><button type="button" key={d} onClick={()=>manual(vin+d)}>{d<0?'−':'+'}0.05 V</button>)}</div>
    <Choices label="使能 EN" items={['0 V','3.8 V']} value={en} change={setEn}/><Slider label="负载 ILOAD" min={0} max={350} step={5} value={load} change={setLoad} unit="mA"/>
    <p style={{margin:0,fontSize:12,color:gray}}>上轨 VIN（暖灰）/ VOUT（钢蓝）0–5.5 V · 下轨 IQ（橙）0–0.25 mA · 虚线为 UVLO 翻转</p>
  </div>
}
