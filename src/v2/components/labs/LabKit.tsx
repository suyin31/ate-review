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
export function Wire({d,color=gray}: {d:string;color?:string}) {return <path d={d} fill="none" stroke={color} strokeWidth="2"/>}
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
      const w=canvas.clientWidth,h=110,r=devicePixelRatio
      if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){canvas.width=Math.round(w*r);canvas.height=Math.round(h*r)}
      const ctx=canvas.getContext('2d')
      if(!ctx||!w)return
      ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h)
      const css=getComputedStyle(canvas)
      const color=(token:string)=>css.getPropertyValue(token).trim()
      const y=(v:number)=>h-12-v*(h-24)
      ctx.strokeStyle=color('--line-strong');ctx.lineWidth=1;ctx.setLineDash([3,4])
      ctx.beginPath()
      for(const level of levels){ctx.moveTo(0,y(level));ctx.lineTo(w,y(level))}
      for(const x of marks){ctx.moveTo(x*w,4);ctx.lineTo(x*w,h-4)}
      ctx.stroke();ctx.setLineDash([])
      if(cursor!==undefined){ctx.strokeStyle=color('--ink-3');ctx.beginPath();ctx.moveTo(cursor*w,0);ctx.lineTo(cursor*w,h);ctx.stroke()}
      if(shade && traces.length===2){
        ctx.beginPath()
        for(let i=0;i<=w;i++)ctx.lineTo(i,y(traces[0].at(i/w)))
        for(let i=w;i>=0;i--)ctx.lineTo(i,y(traces[1].at(i/w)))
        ctx.closePath();ctx.fillStyle=color('--accent');ctx.globalAlpha=.18;ctx.fill();ctx.globalAlpha=1
      }
      for(const trace of traces){
        ctx.beginPath();ctx.strokeStyle=color(trace.token);ctx.lineWidth=2
        for(let i=0;i<=w;i++){const v=y(trace.at(i/w));if(i===0)ctx.moveTo(i,v);else ctx.lineTo(i,v)}
        ctx.stroke()
      }
      ctx.fillStyle=color('--ink');ctx.font='12px '+css.getPropertyValue('--font-mono')
      for(const tick of ticks)ctx.fillText(tick.text,Math.min(w-45,tick.x*w+3),h-1)
    }
    draw()
    const observer=new ResizeObserver(draw);observer.observe(canvas)
    return ()=>observer.disconnect()
  },[traces,marks,levels,cursor,shade,ticks])
  useEffect(()=>{const el=ref.current;if(el&&scroll!==undefined)el.parentElement!.scrollLeft=scroll*el.clientWidth},[scroll])
  return <figure className="lab-scope"><figcaption>{label}</figcaption><div tabIndex={wide?0:undefined}><canvas ref={ref} style={{width:wide?'max(100%, 1400px)':'100%'}} role="img" aria-label={label}/></div></figure>
}
