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
export function Wire({d,color=gray,active=false}: {d:string;color?:string;active?:boolean}) {
  return <path d={d} fill="none" stroke={active?blue:color} strokeWidth="1.8" strokeLinecap={active?'round':undefined} style={active?{filter:'drop-shadow(0 0 2px rgba(43,91,132,.35))'}:undefined}/>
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
export function Symbol({type,x,y,scale=1}: {type:SymbolType;x:number;y:number;scale?:number}) {
  return <path d={SYMBOLS[type]} transform={`translate(${x} ${y})${scale===1?'':` scale(${scale})`}`} fill="none" stroke={gray} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
}
export function Flow({d,current}: {d:string;current:number}) {
  if (current < 0.001) return null
  const duration = 2 / current
  return <g className="lab-flow">{[0,1,2].map(i=><circle key={i} r="2.8" fill={blue}><animateMotion path={d} dur={duration+'s'} begin={-duration*i/3+'s'} repeatCount="indefinite"/></circle>)}</g>
}
export function Bubble({x,y,text,color=blue}: {x:number;y:number;text:string;color?:string}) {
  const w = text.length*8+14
  return <g transform={`translate(${x} ${y})`}><rect x={-w/2} y="-12" width={w} height="22" rx="8" fill="var(--surface)" stroke={color}/><text textAnchor="middle" y="4" fill={color}>{text}</text></g>
}
type Trace = {token:string; at:(x:number)=>number}
export function Scope({label,traces,marks=[],levels=[],cursor,wide=false,scroll,shade=false,ticks=[]}: {label:string;traces:Trace[];marks?:number[];levels?:number[];cursor?:number;wide?:boolean;scroll?:number;shade?:boolean;ticks?:{x:number;text:string}[]}) {
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const canvas=ref.current!
    const draw=()=>{
      const w=canvas.clientWidth,h=132,plotH=h-18,r=devicePixelRatio
      if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){canvas.width=Math.round(w*r);canvas.height=Math.round(h*r)}
      const ctx=canvas.getContext('2d')
      if(!ctx||!w)return
      ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h)
      const css=getComputedStyle(canvas)
      const color=(token:string)=>css.getPropertyValue(token).trim()
      const y=(v:number)=>plotH-10-v*(plotH-20)
      ctx.lineWidth=1
      ctx.strokeStyle='rgba(28,27,24,.08)';ctx.beginPath()
      for(let i=1;i*40<w;i++)if(i%4){const gx=i*40+.5;ctx.moveTo(gx,0);ctx.lineTo(gx,plotH)}
      for(let j=1;j*40<plotH;j++)if(j%4){const gy=j*40+.5;ctx.moveTo(0,gy);ctx.lineTo(w,gy)}
      ctx.stroke()
      ctx.strokeStyle='rgba(28,27,24,.16)';ctx.beginPath()
      for(let i=0;i*40<=w;i+=4){const gx=i*40+.5;ctx.moveTo(gx,0);ctx.lineTo(gx,plotH)}
      for(let j=0;j*40<=plotH;j+=4){const gy=j*40+.5;ctx.moveTo(0,gy);ctx.lineTo(w,gy)}
      ctx.moveTo(0,plotH+.5);ctx.lineTo(w,plotH+.5)
      ctx.stroke()
      ctx.strokeStyle=color('--line-strong');ctx.setLineDash([3,4])
      ctx.beginPath()
      for(const level of levels){ctx.moveTo(0,y(level));ctx.lineTo(w,y(level))}
      for(const x of marks){ctx.moveTo(x*w,4);ctx.lineTo(x*w,plotH-4)}
      ctx.stroke();ctx.setLineDash([])
      if(cursor!==undefined){ctx.strokeStyle=color('--ink-3');ctx.beginPath();ctx.moveTo(cursor*w,0);ctx.lineTo(cursor*w,plotH);ctx.stroke()}
      if(shade && traces.length===2){
        ctx.beginPath()
        for(let i=0;i<=w;i++)ctx.lineTo(i,y(traces[0].at(i/w)))
        for(let i=w;i>=0;i--)ctx.lineTo(i,y(traces[1].at(i/w)))
        ctx.closePath();ctx.fillStyle=color('--accent');ctx.globalAlpha=.18;ctx.fill();ctx.globalAlpha=1
      }
      ctx.lineJoin='round';ctx.lineCap='round'
      for(const trace of traces){
        ctx.beginPath()
        for(let i=0;i<=w;i++){const v=y(trace.at(i/w));if(i===0)ctx.moveTo(i,v);else ctx.lineTo(i,v)}
        ctx.strokeStyle=color(trace.token)
        ctx.save();ctx.globalAlpha=.2;ctx.lineWidth=3;ctx.stroke();ctx.restore()
        ctx.lineWidth=1.8;ctx.stroke()
      }
      ctx.strokeStyle='rgba(28,27,24,.22)';ctx.lineWidth=1;ctx.beginPath()
      for(let i=0;i*40<=w;i++){const gx=i*40+.5;ctx.moveTo(gx,plotH);ctx.lineTo(gx,plotH+(i%4===0?5:3))}
      for(const tick of ticks){const tx=tick.x*w;ctx.moveTo(tx,plotH);ctx.lineTo(tx,plotH+4)}
      ctx.stroke()
      ctx.fillStyle=color('--ink-2');ctx.font='11px '+css.getPropertyValue('--font-mono')
      for(const tick of ticks)ctx.fillText(tick.text,Math.min(w-45,tick.x*w+3),h-4)
    }
    draw()
    const observer=new ResizeObserver(draw);observer.observe(canvas)
    return ()=>observer.disconnect()
  },[traces,marks,levels,cursor,shade,ticks])
  useEffect(()=>{const el=ref.current;if(el&&scroll!==undefined)el.parentElement!.scrollLeft=scroll*el.clientWidth},[scroll])
  return <figure className="lab-scope"><figcaption>{label}</figcaption><div tabIndex={wide?0:undefined}><canvas ref={ref} style={{width:wide?'max(100%, 1400px)':'100%'}} role="img" aria-label={label}/></div></figure>
}
