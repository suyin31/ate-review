import {useState} from 'react'
import {Bubble,Choices,Circuit,Flow,Junction,Scope,Slider,Symbol,Terminal,Wire,blue,clay,gray,useClock,volts} from './LabKit'

const VDD=3.3,VIH=0.7*VDD,CB=100
const STAGES=['START','地址','读','ACK','数据']
const RATES=['100 kHz','400 kHz']
type Low={from:number;to:number;host:boolean}

export default function I2cLab(){
  const [stage,setStage]=useState(1),[ack,setAck]=useState(0),[rate,setRate]=useState(0),[rp,setRp]=useState(4)
  const time=useClock(stage+'-'+ack+'-'+rate)
  const T=rate?2.5:10,tsu=rate?100:250,tau=rp*CB/1000
  const dataFrame=stage===4,acked=ack===0
  const bits=dataFrame?[...Array.from({length:8},(_,i)=>acked?(0x3c>>(7-i))&1:1),1]:[1,0,1,0,0,0,0,1,ack]
  const slaveBit=(k:number)=>dataFrame?k<=8:k===9
  const names=dataFrame?['D7','D6','D5','D4','D3','D2','D1','D0','主机 NACK']:['A6','A5','A4','A3','A2','A1','A0','R',ack?'NACK':'ACK']
  const sdaLows:Low[]=[{from:0.3*T,to:1.05*T,host:true},
    ...bits.flatMap((b,i)=>b?[]:[{from:(i+1.05)*T,to:(i+2.05)*T,host:!slaveBit(i+1)}]),{from:10.05*T,to:10.75*T,host:true}]
  const sclLows:Low[]=[{from:0.6*T,to:1.5*T,host:true},...Array.from({length:9},(_,i)=>({from:(i+2)*T,to:(i+2.5)*T,host:true}))]
  function bus(lows:Low[],us:number){
    const hit=lows.filter(l=>us>=l.from&&us<l.to)
    if(hit.length)return {v:0,host:hit.some(l=>l.host),slave:hit.some(l=>!l.host)}
    const last=Math.max(-Infinity,...lows.filter(l=>l.to<=us).map(l=>l.to))
    return {v:VDD*(1-Math.exp(-(us-last)/tau)),host:false,slave:false}
  }
  const [s0,s1]=[[-0.5,1],[1,8],[8,9],[9,10],[0,11]][stage].map(u=>u*T)
  const t=s0+time*(s1-s0)/4%(s1-s0)
  const scl=bus(sclLows,t),sda=bus(sdaLows,t)
  const sclHigh=scl.v>=VIH,sdaHigh=sda.v>=VIH
  const setup=(0.45*T+(0.357-1.204)*tau)*1000
  const rises=bits.some((b,i)=>b&&(i===0||!bits[i-1]))
  const viol=rises&&setup<tsu
  const sclWeak=1-Math.exp(-0.5*T/tau)<0.7
  const slot=Math.floor(t/T)
  const current=slot<1?'START：SCL 高时 SDA 下降':slot>=10?'STOP：SCL 高时 SDA 上升':`第 ${slot} 拍 ${names[slot-1]} = ${bits[slot-1]}`
  const who=sda.slave?'GX100 拉低 SDA':sda.host?'主机拉低 SDA':sdaHigh?'SDA 已释放为高':'SDA 释放，Rp 给 Cb 充电'
  const result=stage===3?(ack?'NACK：从机不拉，SDA 保持高':'ACK：GX100 在第 9 拍拉低 SDA')
    :dataFrame?(acked?'GX100 送出 0x3C，第 9 拍主机 NACK 结束读':'地址被 NACK，从机不驱动，读到 0xFF'):'主机发送地址 0x50 + R'
  const [w0,w1]=[-0.5*T,11*T],span=w1-w0
  const x=(us:number)=>(us-w0)/span
  const windows=Array.from({length:9},(_,i)=>[x((i+1.5)*T+0.357*tau-tsu/1000),x((i+2)*T)]).flat()
  const ticks=[{x:x(0.3*T),text:'S'},...names.map((n,i)=>({x:x((i+1)*T),text:`${i+1} ${n}·${bits[i]}`})),{x:x(10.75*T),text:'P'}]
  const sclPull='M130 20V62H40V128',sdaUp='M170 20V84'
  return <div className="v-lab"><Circuit title="VDD 经 Rp 上拉 SCL 与 SDA，ATE 主机两个开漏 NMOS 与 GX100 从机两个 NMOS 共挂总线">
    <Symbol type="vcc" x={150} y={14}/><Wire d="M130 20H170 M130 20V22 M170 20V22 M130 58V62 M170 58V84" color={blue}/>
    <Symbol type="resistor" x={130} y={40}/><Symbol type="resistor" x={170} y={40}/>
    <Wire d="M40 62H166a4 4 0 0 1 8 0H260" color={sclHigh?blue:gray}/><Wire d="M80 84H220" color={sdaHigh?blue:gray}/>
    <Wire d="M40 62V92 M40 128V128" color={scl.host?blue:gray}/><Symbol type="nmos" x={34} y={110}/><Symbol type="gnd" x={40} y={134}/><Wire d="M14 110H22" color={scl.host?clay:gray}/>
    <Wire d="M80 84V92" color={sda.host?blue:gray}/><Symbol type="nmos" x={74} y={110}/><Symbol type="gnd" x={80} y={134}/><Wire d="M56 110H62" color={sda.host?clay:gray}/>
    <Wire d="M220 84V92" color={sda.slave?blue:gray}/><Symbol type="nmos" x={214} y={110}/><Symbol type="gnd" x={220} y={134}/><Wire d="M196 110H202" color={sda.slave?clay:gray}/>
    <Wire d="M260 62V92"/><Symbol type="nmos" x={254} y={110}/><Symbol type="gnd" x={260} y={134}/><Wire d="M236 110H242"/>
    {scl.host&&<Flow d={sclPull} current={VDD/rp}/>}
    {sda.host&&<Flow d={sdaUp+'H80V128'} current={VDD/rp}/>}
    {sda.slave&&<Flow d={sdaUp+'H220V128'} current={VDD/rp}/>}
    <Junction x={130} y={62}/><Junction x={170} y={84}/><Terminal x={14} y={110}/>
    <text x="162" y="12">VDD 3.3 V</text><text x="104" y="38">Rp</text><text x="180" y="38">Rp</text><text x="180" y="54">{rp} kΩ</text>
    <text x="46" y="56">SCL</text><text x="86" y="80">SDA</text><text x="230" y="80">Cb {CB} pF</text>
    <text x="10" y="94" fill={scl.host?clay:gray}>{scl.host?'ON':'OFF'}</text><text x="50" y="94" fill={sda.host?clay:gray}>{sda.host?'ON':'OFF'}</text>
    <text x="190" y="94" fill={sda.slave?clay:gray}>{sda.slave?'ON':'OFF'}</text>
    <text x="22" y="164">ATE 主机</text><text x="206" y="164">GX100 从机</text>
    <Bubble x={150} y={112} text={'SDA '+volts(sda.v)} color={sda.slave?clay:sdaHigh?blue:gray}/>
    {viol&&<Bubble x={150} y={140} text="tSU;DAT 违例" color={clay}/>}</Circuit>
    <Scope wide label={`SCL（上，灰）/ SDA（下，钢蓝） · ${RATES[rate]} · 9 个时钟 · 虚线成对为每拍采样窗（SCL 上升前 tSU 至 SCL 下降） · 橙框为第 9 拍 ACK`}
      levels={[0.05+0.4*0.7,0.55+0.4*0.7]} marks={windows} cursor={x(t)} scroll={x(s0)} ticks={ticks}
      traces={[{token:'--accent',at:p=>{const u=(w0+p*span)/T;return u>=9&&u<=10?1.08:-0.06}},
        {token:'--ink-2',at:p=>0.55+0.4*bus(sclLows,w0+p*span).v/VDD},{token:'--primary',at:p=>0.05+0.4*bus(sdaLows,w0+p*span).v/VDD}]}/>
    <span style={{color:viol||sclWeak?clay:blue}}>阶段 {STAGES[stage]} · {current} · {who} {volts(sda.v)} · τ {(tau*1000).toFixed(0)} ns · tSU;DAT {setup.toFixed(0)} ns（要求 ≥ {tsu} ns）{viol?' 违例：SDA 上升沿太慢':''}{sclWeak?' · SCL 高电平未达 0.7 VDD':''} · {result}</span>
    <Choices label="帧阶段" items={STAGES} value={stage} change={setStage}/><Choices label="从机应答" items={['ACK','NACK']} value={ack} change={setAck}/>
    <Choices label="速率" items={RATES} value={rate} change={setRate}/>
    <Slider label="上拉 Rp" min={1} max={20} step={1} value={rp} unit="kΩ" change={setRp}/></div>
}
