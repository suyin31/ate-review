import {useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Scope,Slider,Wire,blue,gray,useClock,volts} from './LabKit'
export default function OneWireLab(){
  const [width,setWidth]=useState(0),[stage,setStage]=useState(0),[slave,setSlave]=useState(1),[rp,setRp]=useState(5),[cb,setCb]=useState(100)
  const reset=width?1000:480,write=reset+200,read=write+140,end=read+16*70
  const starts=[0,write,write+70,read],start=starts[stage],length=[write,70,70,1120][stage]
  const time=useClock(stage+'-'+width+'-'+slave)
  const t=start+time* (stage===3?130:length/4)%length
  const tau=rp*cb/1000, word=0x0198
  function bus(us:number){
    let local=us,master=reset,release=reset,reply=false
    if(us<write){
      reply=!!slave&&us>=reset+30&&us<reset+150
      if(slave&&us>=reset+150)release=reset+150
    }else{
      const slot=Math.floor((us-write)/70)
      local=(us-write)%70
      master=slot===0?60:slot===1?8:3
      const zero=slot>=2&&((word>>(slot-2))&1)===0
      reply=!!slave&&zero&&local>=master&&local<50
      release=slave&&zero?50:master
    }
    const host=local<master
    const v=host||reply?0:3.3*(1-Math.exp(-Math.max(0,local-release)/tau))
    return {host,reply,v}
  }
  const {host,reply,v}=bus(t),leg=reply?236:62
  const upper='M148 20V30l-5 4 10 6 -10 6 10 6 -5 4V76'
  const tail=host||reply?`H${leg}V101h-4v21h4v24`:'H180V107'
  const sampleMarks=Array.from({length:18},(_,i)=>(write+70*i+15)/end)
  const decoded=Array.from({length:16},(_,i)=>Number(bus(read+70*i+15).v>=2.31)<<i).reduce((a,b)=>a|b,0)
  const hex=(n:number)=>n.toString(16).padStart(2,'0').toUpperCase()
  return <div className="v-lab"><Circuit title="ATE 与 GX1831 共用开漏 DQ 总线"><Wire d={upper} color={blue}/><Wire d="M62 76H236 M62 76V101h-4v21h4v24m-10 0h20 M236 76V101h-4v21h4v24m-10 0h20 M52 101v21m-20 -11h20 M226 101v21m-18 -11h18 M180 76v31m-10 0h20m-20 6h20m-10 0v33m-10 0h20"/>
    <Flow d={upper+tail} current={(3.3-v)/rp*3}/><text x="112" y="15">VDD 3.3 V</text><text x="163" y="49">Rp</text><text x="18" y="164">ATE 主机</text><text x="205" y="164">GX1831</text><text x="147" y="122">Cb</text><Bubble x={64} y={52} text={'DQ '+volts(v)} color={v>=2.31?blue:gray}/></Circuit>
    <Scope wide ticks={[{x:0,text:'Reset · 0 µs'},{x:(reset+30)/end,text:`Presence · ${reset+30} µs`},{x:write/end,text:'W0'},{x:(write+70)/end,text:'W1'},...Array.from({length:16},(_,i)=>({x:(read+70*i)/end,text:`D${i}·${(decoded>>i)&1}`}))]} scroll={start/end} cursor={t/end} label={`DQ(t) · 0–${end} µs · 复位 / 存在 / 写 0、1 / 读温 · 竖线为时隙第 15 µs`} marks={[reset/end,(reset+30)/end,...sampleMarks]} levels={[.7]} traces={[{token:'--primary',at:x=>bus(x*end).v/3.3}]}/>
    <span>{Math.floor(t)} µs · {host?'主机拉低':reply?(stage===0?'Presence ACK':'从机回传 0'):'释放上拉'} · {stage===2&&bus(write+85).v<2.31?'写 1 误判为 0':`读温 LSB 0x${hex(decoded&255)} / MSB 0x${hex(decoded>>8)}`}</span>
    <Choices label="复位脉宽" items={['480 µs 标准','1 ms 宽脉冲']} value={width} change={setWidth}/><Choices label="时隙" items={['复位与存在','写 0','写 1','读温 16-bit']} value={stage} change={setStage}/>
    <Choices label="总线驱动源" items={['主机驱动','从机驱动（存在/回传）']} value={slave} change={setSlave}/><Slider label="上拉 Rp" min={1} max={20} step={1} value={rp} unit="kΩ" change={setRp}/><Slider label="总线 Cb" min={10} max={400} step={10} value={cb} unit="pF" change={setCb}/></div>
}
