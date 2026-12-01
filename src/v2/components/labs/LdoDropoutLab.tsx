import {useEffect,useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Scope,Slider,Wire,blue,clay,gray,volts} from './LabKit'

function point(vin:number,en:number,load:number,awake:boolean){
  const on=Boolean(en)&&(vin>=1.94||(awake&&vin>=1.78))
  const limit=load>300, delivered=limit?300-(load-300):load
  const drop=.25+.05*delivered/300
  const out=on?Math.min(3.3,Math.max(0,vin-drop))*(limit?delivered/load:1):0
  const iq=on?0.05+0.18*Math.exp(-((vin-3.3-drop)**2)/.12):0
  return {vin,out,on,iq,delivered:on?delivered:0,region:!on?'关断':limit?'限流折返':out<3.3?'压差区':'稳压 CV'}
}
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
  const sample=(x:number)=>history[Math.round(x*(history.length-1))]
  const manual=(v:number)=>{setAuto(0);setVin(Math.min(5.5,Math.max(0,Math.round(v*100)/100)))}
  const path='M24 66H100v-5h48v5h109v28l-5 4 10 6 -10 6 10 6 -5 4v27'
  return <div className="v-lab"><Circuit title="LDO 调整管、UVLO、输出电容与负载"><Wire d={path} color={color}/><Wire d="M100 74h48m-24 0v26 M202 66v35m-10 0h20m-20 6h20m-10 0v40m-12 0h24 M245 147h24"/>
    <Flow d={path} current={p.delivered/100}/><text x="12" y="86">VIN</text><text x="98" y="46">PMOS</text><text x="216" y="91">ILOAD</text><text x="42" y="116">EN → UVLO / 基准</text><text x="77" y="139">{p.region}</text>
    <Bubble x={45} y={35} text={volts(p.vin)}/><Bubble x={223} y={35} text={volts(p.out)} color={color}/></Circuit>
    <Scope label="参数轨迹 · 上轨 VIN（暖灰）/ VOUT（钢蓝） 0–5.5 V · 下轨 IQ（橙） 0–0.25 mA · 虚线为 UVLO 翻转" levels={[.3]} marks={history.flatMap((v,i)=>i&&v.on!==history[i-1].on?[i/(history.length-1)]:[])} traces={[{token:'--ink-2',at:x=>.35+.65*sample(x).vin/5.5},{token:'--primary',at:x=>.35+.65*sample(x).out/5.5},{token:'--accent',at:x=>sample(x).iq}]}/>
    <span style={{color}}>压差 {volts(vin-p.out)} · 耗散 {((vin-p.out)*p.delivered).toFixed(0)} mW · IQ {p.iq.toFixed(3)} mA</span>
    <Choices label="输入扫描" items={['手动','自动三角波硬扫']} value={auto} change={setAuto}/><Slider label="输入 VIN" min={0} max={5.5} step={.05} value={vin} change={manual} unit="V"/>
    <div className="lab-options">{[-.05,.05].map(d=><button type="button" key={d} onClick={()=>manual(vin+d)}>{d<0?'−':'+'}0.05 V</button>)}</div>
    <Choices label="使能 EN" items={['0 V','3.8 V']} value={en} change={setEn}/><Slider label="负载 ILOAD" min={0} max={350} step={5} value={load} change={setLoad} unit="mA"/></div>
}
