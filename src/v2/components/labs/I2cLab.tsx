import {useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Scope,Slider,Wire,blue,clay,gray,useClock,volts} from './LabKit'
type Edge={t:number;low:boolean;who:string}
export default function I2cLab(){
  const [stage,setStage]=useState(0),[ack,setAck]=useState(0),[rp,setRp]=useState(4)
  const cb=100,end=110,tau=rp*cb/1000,rise=0.847*tau
  const addr=0x50,data=0x3c,byte=stage===4?data:(addr<<1)|0
  const starts=[0,10,80,90,10],lengths=[10,70,10,10,90],start=starts[stage],length=lengths[stage]
  const time=useClock(stage+'-'+ack+'-'+rp)
  const t=start+time*(length/4)%length
  const scl:Edge[]=[],sda:Edge[]=[{t:5,low:true,who:'主机'}]
  for(let k=1;k<=9;k++){
    scl.push({t:10*k,low:true,who:'主机'},{t:10*k+5,low:false,who:''})
    const bit=k<=8?(byte>>(8-k))&1:ack
    sda.push({t:10*k+1,low:!bit,who:k<=8?'主机':'从机'})
  }
  scl.push({t:100,low:true,who:'主机'},{t:102.5,low:false,who:''})
  sda.push({t:101,low:true,who:'主机'},{t:105,low:false,who:''})
  function line(edges:Edge[],us:number){
    let low=false,who='',rel=-Infinity
    for(const e of edges){if(e.t>us)break;if(low&&!e.low)rel=e.t;low=e.low;who=e.low?e.who:''}
    return {low,who,v:low?0:1-Math.exp(-(us-rel)/tau)}
  }
  const c=line(scl,t),d=line(sda,t),slot=Math.min(10,Math.floor(t/10))
  const bitName=(k:number)=>k===0?'START':k===10?'STOP':k===9?(ack?'NACK':'ACK'):stage===4?`D${8-k}`:k===8?'R/W':`A${7-k}`
  const bitValue=(k:number)=>k===9?ack:(byte>>(8-k))&1
  const current=slot===0?'START · SCL 高时 SDA 下降':slot===10?'STOP':`${bitName(slot)} = ${bitValue(slot)}${slot===8&&stage!==4?'（写）':''}`
  const late=line(scl,17.5).v<0.7
  const rpPath=(x:number,y:number)=>`M${x} 20V30l-5 4 10 6 -10 6 10 6 -5 4V${y}`
  const nmos=(x:number,y:number,m:number)=>`M${x} ${y}V${y+20}h${-4*m}v18h${4*m}V150m-10 0h20 M${x-10*m} ${y+20}v18m${-14*m} -9h${14*m}`
  const pull=(x:number,m:number,y:number)=>`H${x}V${y+20}h${-4*m}v18h${4*m}V150`
  const sclDrain=c.low?pull(40,1,55):'',sdaDrain=d.low?(d.who==='从机'?pull(220,-1,100):pull(80,1,100)):''
  const sample=Array.from({length:9},(_,i)=>(10*(i+1)+7.5)/end)
  const ticks=[{x:0,text:'S'},...Array.from({length:9},(_,i)=>({x:(10*(i+1))/end,text:`${bitName(i+1)}·${bitValue(i+1)}`})),{x:100/end,text:'P'}]
  return <div className="v-lab"><Circuit title="I2C 主机与从机共用开漏 SCL、SDA 总线">
    <Wire d="M110 20H190" color={blue}/><Wire d={rpPath(130,55)} color={blue}/><Wire d={rpPath(170,100)} color={blue}/>
    <Wire d="M40 55H166a4 4 0 0 1 8 0H260 M80 100H220"/><Wire d={nmos(40,55,1)+nmos(80,100,1)+nmos(260,55,-1)+nmos(220,100,-1)}/>
    {c.low&&<Flow d={rpPath(130,55)+sclDrain} current={3.3/rp*3}/>}{d.low&&<Flow d={rpPath(170,100)+sdaDrain} current={3.3/rp*3}/>}
    <text x="116" y="14">VDD 3.3 V</text><text x="104" y="46">Rp</text><text x="180" y="46">Rp</text><text x="96" y="70">SCL</text><text x="112" y="115">SDA</text>
    <text x="14" y="170">主机 NMOS</text><text x="210" y="170">从机 NMOS</text>
    <Bubble x={150} y={135} text={'SDA '+volts(d.v*3.3)} color={d.low&&d.who==='从机'?clay:d.v>=0.7?blue:gray}/></Circuit>
    <Scope wide ticks={ticks} scroll={start/end} cursor={t/end} label={`SCL（上）/ SDA（下） · 0–${end} µs · 100 kHz · 虚线竖线为 SCL 高电平中点采样`} marks={sample} levels={[.83,.33]} traces={[{token:'--ink-2',at:x=>.55+.4*line(scl,x*end).v},{token:'--primary',at:x=>.05+.4*line(sda,x*end).v}]}/>
    <span style={{color:rise>1||late?clay:blue}}>当前位 {current} · SDA {volts(d.v*3.3)}（{d.low?d.who+'拉低':'上拉释放'}） · 上升时间 {(rise*1000).toFixed(0)} ns{rise>1?' > 1000 ns 超标准模式上限':''}{late?' · 采样时 SCL 未过 0.7 VDD':''}</span>
    <Choices label="帧步进" items={['START','地址','R/W','ACK','数据']} value={stage} change={setStage}/><Choices label="从机应答" items={['ACK','NACK']} value={ack} change={setAck}/>
    <Slider label="上拉 Rp" min={1} max={20} step={1} value={rp} unit="kΩ" change={setRp}/></div>
}
