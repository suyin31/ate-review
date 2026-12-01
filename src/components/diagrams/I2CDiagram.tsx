import { useState } from 'react'
import { Choices } from './Controls'

const names = ['Start','Addr','ACK','Write 0','Write 1','Read Gap']
const notes = ['SCL 保持高，SDA 从高变低，表示传输开始。','这里取一个地址位示意：SCL 高时，SDA 保持高，采到 1。','发送方释放 SDA，接收方拉低；SCL 高时读到 0 就是应答。','发送方拉低 SDA，在 SCL 高电平中点采到 0。','发送方释放 SDA，上拉使它变高，在 SCL 高电平中点采到 1。','主机在 SCL 低时交出 SDA。此处示意总线被上拉，下一拍由从机给出数据。']
export default function I2CDiagram({ className = '' }: { className?: string }) {
  const [active,setActive] = useState(0)
  return <section className={'diagram '+className}><h3>动手看一眼：I²C 采样窗口</h3>
    <Choices labels={names} selected={active} change={setActive}/>
    <div className="diagram-pair"><svg viewBox="0 0 420 155" role="img" aria-label={'I²C 示意时序，当前段 '+names[active]}>
      <text x="0" y="52">SCL</text><text x="0" y="100">SDA</text>
      {names.map((name,i) => <g key={name} transform={'translate('+(44+60*i)+' 0)'}>
        {i===active && <rect x="0" y="20" width="60" height="103" fill="var(--primary-soft)"/>}
        <g className="wires" style={{stroke:i===active?'var(--primary)':'var(--ink-2)'}}>
          <path d={i===0?'M0 40H52V64H60':i===5?'M0 64H60':'M0 64H12V40H48V64H60'}/>
          <path d={['M0 86H30v24h30','M0 110H6V86h54','M0 86H6v24h54','M0 110h60','M0 110h6V86h54','M0 86h60'][i]}/>
          {i>0 && i<5 && <path d="M30 32v84" strokeDasharray="3 4"/>}
        </g><text x="30" y="144" textAnchor="middle" fontSize="11">{name}</text>
      </g>)}
    </svg><p><strong>{names[active]}</strong><br/>{notes[active]}</p></div>
  </section>
}
