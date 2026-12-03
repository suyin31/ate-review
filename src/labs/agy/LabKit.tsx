import { useEffect, useRef, useState, type ReactNode } from 'react'
import './labs.css'

export const blue = 'var(--primary)', clay = 'var(--accent)', gray = 'var(--ink-2)'
export const volts = (n: number) => n.toFixed(2) + ' V'
export function useClock(reset: string | number, running = true) {
  const [time, setTime] = useState(0)
  useEffect(() => {
    setTime(0)
    if (!running) return
    const start = performance.now()
    const id = window.setInterval(() => setTime((performance.now() - start) / 1000), 60)
    return () => clearInterval(id)
  }, [reset, running])
  return time
}
export function Choices({label, items, value, change}: {label:string; items:string[]; value:number; change:(i:number)=>void}) {
  return <div role="group" aria-label={label}><strong>{label}</strong><div className="lab-options">{items.map((item,i)=><button type="button" key={item} aria-pressed={i===value} onClick={()=>change(i)}>{item}</button>)}</div></div>
}
export function Slider({label,value,min,max,step,unit,change}: {label:string;value:number;min:number;max:number;step:number;unit:string;change:(n:number)=>void}) {
  return <label className="lab-range"><span>{label} <b>{value} {unit}</b></span><input type="range" min={min} max={max} step={step} value={value} onChange={e=>change(e.currentTarget.valueAsNumber)}/></label>
}
export function Circuit({title,children}: {title:string;children:ReactNode}) {
  return <svg className="lab-circuit" viewBox="0 0 300 180" role="img" aria-label={title}>{children}</svg>
}
/* 画布配色（OJO C 节）：paper 为画布底，挖空元件下的网格；ink 为元件描边 */
export const paper = '#EDE8DB', ink = '#2C2825', steel = '#3D6E8A', wireGray = '#9E9385'
const glow = 'drop-shadow(0 0 2.5px rgba(61,110,138,.35))'
/* 导线：gray = 非活跃 1.8px；active 或 blue = 活跃 2.8px 钢蓝 + 辉光；其它颜色（赤陶等）按原色 2.8px */
export function Wire({d,color=gray,active=false}: {d:string;color?:string;active?:boolean}) {
  const on=active||color===blue, idle=!on&&color===gray
  return <path d={d} fill="none" stroke={on?steel:idle?wireGray:color} strokeWidth={idle?1.8:2.8} strokeLinecap="round" strokeLinejoin="round" style={on?{filter:glow}:undefined}/>
}
export type SymbolType = 'resistor'|'cap'|'nmos'|'pmos'|'opamp'|'gnd'|'vcc'
const SYMBOLS: Record<SymbolType,string> = {
  resistor: 'M0 -18v5l-5 3 10 5 -10 5 10 5 -10 5 5 3v5',
  cap: 'M0 -14v11M-10 -3h20M-10 3h20M0 3v11',
  nmos: 'M-12 0h6M-6 -10v20M-2 -12v24M-2 -9h8v-9M-2 9h8v9M2 6l4 3 -4 3',
  pmos: 'M-14 0h4M-8 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M-4 -10v20M0 -12v24M0 -9h8v-9M0 9h8v9M6 -12l-4 3 4 3',
  opamp: 'M-14 -8h4M-14 8h4M-10 -15v30l24 -15zM14 0h4M-7 -8h4M-7 8h4M-5 6v4',
  gnd: 'M0 -6v6M-9 0h18M-5.5 4h11M-2 8h4',
  vcc: 'M0 6v-10M-5 -1l5 -5 5 5M-8 -6h16',
}
/* 运放三角形内部也要盖住网格 */
const FILLS: Partial<Record<SymbolType,string>> = {opamp: 'M-10 -15v30l24 -15z'}
export function Symbol({type,x,y,scale=1}: {type:SymbolType;x:number;y:number;scale?:number}) {
  const d=SYMBOLS[type]
  return <g transform={`translate(${x} ${y})${scale===1?'':` scale(${scale})`}`} strokeLinejoin="round">
    {FILLS[type]&&<path d={FILLS[type]} fill={paper}/>}
    {/* 挖空：同 path 的 5px 纸色宽描边，butt 端点不吃掉相接的导线 */}
    <path d={d} fill="none" stroke={paper} strokeWidth="5" strokeLinecap="butt"/>
    <path d={d} fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round"/>
  </g>
}
/* 开路端子：空心圆 r3.5 */
export function Terminal({x,y}: {x:number;y:number}) {
  return <circle cx={x} cy={y} r="3.5" fill={paper} stroke={steel} strokeWidth="1.5"/>
}
/* 导线汇合节点：实心圆 r5 */
export function Junction({x,y,color=steel}: {x:number;y:number;color?:string}) {
  return <circle cx={x} cy={y} r="5" fill={color}/>
}
export function Flow({d,current}: {d:string;current:number}) {
  if (current < 0.001) return null
  const duration = 2 / current
  return <g className="lab-flow">{[0,1,2].map(i=><circle key={i} r="3.2" fill="#C8643C"><animateMotion path={d} dur={duration+'s'} begin={-duration*i/3+'s'} repeatCount="indefinite"/></circle>)}</g>
}
/* 节点气泡：纸色底、11px 等宽、底部 5px 尾巴指向节点；color 仅在非钢蓝/灰（告警）时用于描边 */
export function Bubble({x,y,text,color=blue}: {x:number;y:number;text:string;color?:string}) {
  const w = [...text].reduce((n,c)=>n+(c.charCodeAt(0)>0x2e80?11:6.7),0)+16
  const stroke = color===blue||color===gray ? 'rgba(61,110,138,.45)' : color
  const l=-w/2, r=w/2
  const outline=`M${l+5} -9H${r-5}a5 5 0 0 1 5 5v8a5 5 0 0 1 -5 5H5l-5 5 -5 -5H${l+5}a5 5 0 0 1 -5 -5v-8a5 5 0 0 1 5 -5z`
  return <g transform={`translate(${x} ${y})`}><g className="lab-bubble">
    <path d={outline} fill="#FDFAF5" stroke={stroke} strokeWidth="1" strokeLinejoin="round"/>
    <text x={1} y="3.8" textAnchor="middle" fill="#1E1A16">{text}</text>
  </g></g>
}
type Trace = {token:string; at:(x:number)=>number}
/* 示波器深色面板上的亮色波形：按 trace token 映射 */
const SCOPE_COLORS: Record<string,string> = {'--primary':'#6FB3D9','--accent':'#E2A06E','--ink-2':'#A8B29A','--ink-3':'#7C8770'}
const scopeColor=(token:string)=>SCOPE_COLORS[token]??'#A8B29A'
const alpha=(hex:string,a:number)=>{const n=parseInt(hex.slice(1),16);return `rgba(${n>>16},${n>>8&255},${n&255},${a})`}
const SCOPE_TEXT='rgba(168,214,176,.92)'
export function Scope({label,traces,marks=[],levels=[],cursor,wide=false,scroll,shade=false,ticks=[]}: {label:string;traces:Trace[];marks?:number[];levels?:number[];cursor?:number;wide?:boolean;scroll?:number;shade?:boolean;ticks?:{x:number;text:string}[]}) {
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const canvas=ref.current!
    const draw=()=>{
      const w=canvas.clientWidth,h=148,plotH=h-30,r=devicePixelRatio
      if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){canvas.width=Math.round(w*r);canvas.height=Math.round(h*r)}
      const ctx=canvas.getContext('2d')
      if(!ctx||!w)return
      ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h)
      const css=getComputedStyle(canvas)
      const mono=css.getPropertyValue('--font-mono')||'monospace'
      const y=(v:number)=>plotH-10-v*(plotH-20)
      ctx.lineWidth=1
      // 次格 8px（跳过主格位置）
      ctx.strokeStyle='rgba(80,160,90,.08)';ctx.beginPath()
      for(let gx=8;gx<w;gx+=8)if(gx%40){ctx.moveTo(gx+.5,0);ctx.lineTo(gx+.5,plotH)}
      for(let gy=8;gy<plotH;gy+=8)if(gy%40){ctx.moveTo(0,gy+.5);ctx.lineTo(w,gy+.5)}
      ctx.stroke()
      // 主格 40px
      ctx.strokeStyle='rgba(80,160,90,.18)';ctx.beginPath()
      for(let gx=40;gx<w;gx+=40){ctx.moveTo(gx+.5,0);ctx.lineTo(gx+.5,plotH)}
      for(let gy=40;gy<plotH;gy+=40){ctx.moveTo(0,gy+.5);ctx.lineTo(w,gy+.5)}
      ctx.stroke()
      ctx.strokeStyle='rgba(140,200,150,.35)';ctx.beginPath();ctx.moveTo(0,plotH+.5);ctx.lineTo(w,plotH+.5);ctx.stroke()
      // 门限 / 标记虚线
      ctx.strokeStyle='rgba(140,200,150,.32)';ctx.setLineDash([3,4])
      ctx.beginPath()
      for(const level of levels){ctx.moveTo(0,y(level));ctx.lineTo(w,y(level))}
      for(const x of marks){ctx.moveTo(x*w,4);ctx.lineTo(x*w,plotH-4)}
      ctx.stroke()
      // 游标：赤陶虚线
      if(cursor!==undefined){ctx.strokeStyle='rgba(200,100,60,.8)';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(cursor*w+.5,0);ctx.lineTo(cursor*w+.5,plotH);ctx.stroke()}
      ctx.setLineDash([])
      if(shade && traces.length===2){
        ctx.beginPath()
        for(let i=0;i<=w;i++)ctx.lineTo(i,y(traces[0].at(i/w)))
        for(let i=w;i>=0;i--)ctx.lineTo(i,y(traces[1].at(i/w)))
        ctx.closePath();ctx.fillStyle=alpha(scopeColor('--accent'),.2);ctx.fill()
      }
      ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=2
      for(const trace of traces){
        const c=scopeColor(trace.token)
        ctx.beginPath()
        for(let i=0;i<=w;i++){const v=y(trace.at(i/w));if(i===0)ctx.moveTo(i,v);else ctx.lineTo(i,v)}
        ctx.save();ctx.strokeStyle=c;ctx.shadowColor=alpha(c,.35);ctx.shadowBlur=4;ctx.stroke();ctx.restore()
      }
      ctx.strokeStyle='rgba(140,200,150,.4)';ctx.lineWidth=1;ctx.beginPath()
      for(let gx=0;gx<=w;gx+=8){ctx.moveTo(gx+.5,plotH);ctx.lineTo(gx+.5,plotH+(gx%40===0?5:2))}
      for(const tick of ticks){const tx=tick.x*w;ctx.moveTo(tx,plotH);ctx.lineTo(tx,plotH+4)}
      ctx.stroke()
      ctx.fillStyle=SCOPE_TEXT;ctx.font='10.5px '+mono
      // 刻度标签：按 x 排序，与上一个已画标签间距 < 46px 则跳过（保留小竖线）；最长 12 字符；右缘夹紧
      ctx.textAlign='left';ctx.textBaseline='alphabetic'
      let last=-Infinity
      for(const tick of [...ticks].sort((a,b)=>a.x-b.x)){
        const tx=tick.x*w
        if(tx-last<46)continue
        last=tx
        const chars=[...tick.text],text=chars.length>12?chars.slice(0,11).join('')+'…':tick.text
        ctx.fillText(text,Math.max(2,Math.min(tx+3,w-48)),h-8)
      }
    }
    draw()
    const observer=new ResizeObserver(draw);observer.observe(canvas)
    return ()=>observer.disconnect()
  },[traces,marks,levels,cursor,shade,ticks])
  useEffect(()=>{const el=ref.current;if(el&&scroll!==undefined)el.parentElement!.scrollLeft=scroll*el.clientWidth},[scroll])
  return <figure className="lab-scope"><figcaption>{label}</figcaption><div className="lab-scope-panel" tabIndex={wide?0:undefined}><canvas ref={ref} style={{width:wide?'max(100%, 1400px)':'100%'}} role="img" aria-label={label}/></div></figure>
}
