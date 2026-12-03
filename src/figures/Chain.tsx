import type { ReactNode } from 'react'
import type { FigureSpec } from '../lib/figures'
import { useNarrow } from '../lib/figures'

type Link = { id: string; label: string; note?: string; noteSide?: 'left' | 'center' }
type Branch = { from: string; nodes: string[]; tail?: string }
type Legend = { label: string; style: 'solid' | 'dashed' }

function isLink(v: unknown): v is Link {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    typeof o.label === 'string' &&
    (o.note === undefined || typeof o.note === 'string') &&
    (o.noteSide === undefined || o.noteSide === 'left' || o.noteSide === 'center')
  )
}

function isLegend(v: unknown): v is Legend {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return typeof o.label === 'string' && (o.style === 'solid' || o.style === 'dashed')
}

function parseBranch(v: unknown): Branch | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (typeof o.from !== 'string' || !Array.isArray(o.nodes)) return null
  const nodes = o.nodes.filter((n): n is string => typeof n === 'string')
  return { from: o.from, nodes, tail: typeof o.tail === 'string' ? o.tail : undefined }
}

function parse(spec: FigureSpec) {
  const links = Array.isArray(spec.links) ? spec.links.filter(isLink) : []
  const legend = Array.isArray(spec.legend) ? spec.legend.filter(isLegend) : []
  const branch = parseBranch(spec.branch)
  return { links, legend, branch }
}

/** 估算文字宽度：CJK 按 1 个字号宽，其余按 0.6 个字号宽。 */
function textWidth(s: string, fs: number): number {
  let w = 0
  for (const ch of s) w += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? fs : fs * 0.6
  return w
}

/* 箭头规则：线段离起点框 3px 起；6px 实心箭头，尖端离终点框 3px。 */
const LINE_START = 3
const TIP = 3
const HEAD = 6
const HEAD_HALF = 3
/** Force / Sense 两条线相对节点中线的偏移（两线间距 16px）。 */
const DUAL = 8

function DualH({ from, to, y }: { from: number; to: number; y: number }) {
  const x1 = from + LINE_START
  const tip = to - TIP
  const x2 = tip - HEAD
  const yf = y - DUAL
  const ys = y + DUAL
  return (
    <g>
      <line className="ln" x1={x1} y1={yf} x2={x2} y2={yf} />
      <polygon className="ah" points={`${x2},${yf - HEAD_HALF} ${tip},${yf} ${x2},${yf + HEAD_HALF}`} />
      <line className="ln-m" x1={x1} y1={ys} x2={x2} y2={ys} />
      <polygon className="ah" points={`${x2},${ys - HEAD_HALF} ${tip},${ys} ${x2},${ys + HEAD_HALF}`} />
    </g>
  )
}

function DualV({ from, to, x }: { from: number; to: number; x: number }) {
  const y1 = from + LINE_START
  const tip = to - TIP
  const y2 = tip - HEAD
  const xf = x - DUAL
  const xs = x + DUAL
  return (
    <g>
      <line className="ln" x1={xf} y1={y1} x2={xf} y2={y2} />
      <polygon className="ah" points={`${xf - HEAD_HALF},${y2} ${xf},${tip} ${xf + HEAD_HALF},${y2}`} />
      <line className="ln-m" x1={xs} y1={y1} x2={xs} y2={y2} />
      <polygon className="ah" points={`${xs - HEAD_HALF},${y2} ${xs},${tip} ${xs + HEAD_HALF},${y2}`} />
    </g>
  )
}

/** 顶部图例：18px 线样 + 10px mono 文字，横向依次排开。 */
function LegendRow({ legend, x0, y }: { legend: Legend[]; x0: number; y: number }) {
  let x = x0
  return (
    <g>
      {legend.map((l) => {
        const lx = x
        const tx = lx + 18 + 6
        x = tx + textWidth(l.label, 10) + 20
        return (
          <g key={l.label}>
            <line className={l.style === 'solid' ? 'ln' : 'ln-m'} x1={lx} y1={y} x2={lx + 18} y2={y} />
            <text className="mono" x={tx} y={y} fontSize={10} dominantBaseline="central">
              {l.label}
            </text>
          </g>
        )
      })}
    </g>
  )
}

function Desktop({ links, legend, branch }: ReturnType<typeof parse>) {
  const W = 720
  const x0 = 18
  const w = 108
  const gap = 36
  const y = 40
  const h = 42
  const cy = y + h / 2
  const noteY = y + h + 14
  const noteOff = 12

  const bw = 120
  const bh = 26
  const firstDrop = 34
  const nextDrop = 14
  const tailDrop = 10

  const fromIdx = branch ? links.findIndex((l) => l.id === branch.from) : -1
  const items: ReactNode[] = []
  let H = noteY + 14

  if (branch && fromIdx >= 0) {
    const bcx = x0 + fromIdx * (w + gap) + w / 2
    const bx = bcx - bw / 2
    let cur = y + h
    branch.nodes.forEach((label, i) => {
      const by = cur + (i === 0 ? firstDrop : nextDrop)
      items.push(
        <g key={`b-${i}`}>
          <line className="ln-m" x1={bcx} y1={cur} x2={bcx} y2={by} />
          <rect className="bx-p" x={bx} y={by} width={bw} height={bh} rx={6} />
          <text className="mono" x={bcx} y={by + bh / 2} fontSize={10.5} textAnchor="middle"
            dominantBaseline="central">
            {label}
          </text>
        </g>,
      )
      cur = by + bh
    })
    if (branch.tail) {
      const gy = cur + tailDrop
      items.push(
        <g key="b-tail">
          <line className="ln-m" x1={bcx} y1={cur} x2={bcx} y2={gy - 4} />
          <line className="ln" x1={bcx} y1={gy - 4} x2={bcx} y2={gy} />
          <line className="ln" x1={bcx - 6} y1={gy} x2={bcx + 6} y2={gy} />
          <line className="ln" x1={bcx - 3} y1={gy + 3} x2={bcx + 3} y2={gy + 3} />
          <text className="mono" x={bcx + 12} y={gy + 1} fontSize={10} dominantBaseline="central">
            {branch.tail}
          </text>
        </g>,
      )
      cur = gy + 3
    }
    H = Math.max(H, cur + 12)
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
      <LegendRow legend={legend} x0={x0} y={12} />
      {links.map((l, i) => {
        const x = x0 + i * (w + gap)
        const cx = x + w / 2
        const left = l.noteSide === 'left'
        return (
          <g key={l.id}>
            <rect className="bx" x={x} y={y} width={w} height={h} rx={8} />
            <text x={cx} y={cy} fontSize={12.5} textAnchor="middle" dominantBaseline="central">
              {l.label}
            </text>
            {l.note && (
              <text className="mono" x={left ? cx - noteOff : cx} y={noteY} fontSize={10.5}
                textAnchor={left ? 'end' : 'middle'} dominantBaseline="central">
                {l.note}
              </text>
            )}
            {i < links.length - 1 && <DualH from={x + w} to={x + w + gap} y={cy} />}
          </g>
        )
      })}
      {items}
    </svg>
  )
}

function Mobile({ links, legend, branch }: ReturnType<typeof parse>) {
  const W = 360
  const x = 20
  const w = 320
  const h = 44
  const seg = 26
  const top = 30
  const cx = x + w / 2
  const footGap = 22

  const foot = branch
    ? `└ ${[...branch.nodes, ...(branch.tail ? [branch.tail] : [])].join(' → ')}`
    : ''

  const items: ReactNode[] = []
  let cur = top
  links.forEach((l, i) => {
    const y = cur
    items.push(
      <g key={l.id}>
        <rect className="bx" x={x} y={y} width={w} height={h} rx={10} />
        <text x={cx} y={l.note ? y + 16 : y + h / 2} fontSize={13} textAnchor="middle"
          dominantBaseline="central">
          {l.label}
        </text>
        {l.note && (
          <text className="mono" x={cx} y={y + 32} fontSize={11} textAnchor="middle"
            dominantBaseline="central" style={{ fill: 'var(--text-muted)' }}>
            {l.note}
          </text>
        )}
      </g>,
    )
    cur = y + h
    if (branch && branch.from === l.id) {
      items.push(
        <text key={`${l.id}-f`} className="mono" x={x + 12} y={cur + footGap / 2 + 1} fontSize={10.5}
          dominantBaseline="central">
          {foot}
        </text>,
      )
      cur += footGap
    }
    if (i < links.length - 1) {
      items.push(<DualV key={`${l.id}-a`} from={cur} to={cur + seg} x={cx} />)
      cur += seg
    }
  })
  const H = cur + 8
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
      <LegendRow legend={legend} x0={x} y={12} />
      {items}
    </svg>
  )
}

/** 1.5 链路图：桌面横排 720（Force/Sense 双线 + 支路），手机纵排 360（支路收成脚注）。 */
export default function Chain({ spec }: { spec: FigureSpec }) {
  const narrow = useNarrow(720)
  const data = parse(spec)
  if (data.links.length === 0) return null
  return narrow ? <Mobile {...data} /> : <Desktop {...data} />
}
