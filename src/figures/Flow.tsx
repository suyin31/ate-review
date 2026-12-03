import type { ReactNode } from 'react'
import type { FigureSpec } from '../lib/figures'
import { useNarrow } from '../lib/figures'

type Step = { id: string; label: string; branch?: string }

function isStep(v: unknown): v is Step {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    typeof o.label === 'string' &&
    (o.branch === undefined || typeof o.branch === 'string')
  )
}

function parse(spec: FigureSpec): { steps: Step[]; accent: Set<string> } {
  const steps = Array.isArray(spec.steps) ? spec.steps.filter(isStep) : []
  const accent = new Set(
    Array.isArray(spec.accent) ? spec.accent.filter((a): a is string => typeof a === 'string') : [],
  )
  return { steps, accent }
}

/** 估算分支小框宽度：CJK 11px/字，其余 6.2px/字，再加 24 内边距，最小 96。 */
function branchWidth(s: string): number {
  let w = 0
  for (const ch of s) w += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? 11 : 6.2
  return Math.max(96, Math.round(w + 24))
}

const serial = (i: number) => String(i + 1).padStart(2, '0')

/* 箭头规则：线段离起点框 3px 起，离终点框 9px 止；7px 实心箭头尖端离终点框 2px。 */
const LINE_START = 3
const LINE_END = 9
const TIP = 2
const HEAD_HALF = 3.5

function ArrowH({ from, to, y }: { from: number; to: number; y: number }) {
  const x1 = from + LINE_START
  const x2 = to - LINE_END
  const tip = to - TIP
  return (
    <g>
      <line className="ln" x1={x1} y1={y} x2={x2} y2={y} />
      <polygon className="ah" points={`${x2},${y - HEAD_HALF} ${tip},${y} ${x2},${y + HEAD_HALF}`} />
    </g>
  )
}

function ArrowV({ from, to, x }: { from: number; to: number; x: number }) {
  const y1 = from + LINE_START
  const y2 = to - LINE_END
  const tip = to - TIP
  return (
    <g>
      <line className="ln" x1={x} y1={y1} x2={x} y2={y2} />
      <polygon className="ah" points={`${x - HEAD_HALF},${y2} ${x},${tip} ${x + HEAD_HALF},${y2}`} />
    </g>
  )
}

function Desktop({ steps, accent }: { steps: Step[]; accent: Set<string> }) {
  const W = 720
  const H = 118
  const pad = 16
  const gap = 22
  const n = steps.length
  const w = (W - pad * 2 - gap * (n - 1)) / n
  const y = 26
  const h = 42
  const by = y + h + 12
  const bh = 24
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
      {steps.map((s, i) => {
        const x = pad + i * (w + gap)
        const cx = x + w / 2
        const bw = s.branch ? branchWidth(s.branch) : 0
        const bx = Math.min(Math.max(cx - bw / 2, pad), W - pad - bw)
        return (
          <g key={s.id}>
            <text className="mono" x={cx} y={y - 14} fontSize={10} textAnchor="middle"
              dominantBaseline="central" style={{ fill: 'var(--text-muted)' }}>
              {serial(i)}
            </text>
            <rect className={accent.has(s.id) ? 'bx-a' : 'bx'} x={x} y={y} width={w} height={h} rx={8} />
            <text x={cx} y={y + h / 2} fontSize={12.5} textAnchor="middle" dominantBaseline="central">
              {s.label}
            </text>
            {i < n - 1 && <ArrowH from={x + w} to={x + w + gap} y={y + h / 2} />}
            {s.branch && (
              <g>
                <line className="ln-m" x1={cx} y1={y + h} x2={cx} y2={by} />
                <rect className="bx-p" x={bx} y={by} width={bw} height={bh} rx={6} />
                <text className="mono" x={bx + bw / 2} y={by + bh / 2} fontSize={10.5}
                  textAnchor="middle" dominantBaseline="central">
                  {s.branch}
                </text>
              </g>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function Mobile({ steps, accent }: { steps: Step[]; accent: Set<string> }) {
  const W = 360
  const x = 20
  const w = 320
  const h = 44
  const bh = 24
  const bGap = 8
  const seg = 28
  const top = 8
  const cx = x + w / 2

  const items: ReactNode[] = []
  let cur = top
  steps.forEach((s, i) => {
    const y = cur
    items.push(
      <g key={s.id}>
        <rect className={accent.has(s.id) ? 'bx-a' : 'bx'} x={x} y={y} width={w} height={h} rx={10} />
        <text className="mono" x={x + 14} y={y + h / 2} fontSize={10} dominantBaseline="central"
          style={{ fill: 'var(--text-muted)' }}>
          {serial(i)}
        </text>
        <text x={cx} y={y + h / 2} fontSize={13} textAnchor="middle" dominantBaseline="central">
          {s.label}
        </text>
      </g>,
    )
    cur = y + h
    if (s.branch) {
      const by = cur + bGap
      items.push(
        <g key={`${s.id}-b`}>
          <line className="ln-m" x1={cx} y1={cur} x2={cx} y2={by} />
          <rect className="bx-p" x={x} y={by} width={w} height={bh} rx={6} />
          <text className="mono" x={cx} y={by + bh / 2} fontSize={11} textAnchor="middle"
            dominantBaseline="central">
            {s.branch}
          </text>
        </g>,
      )
      cur = by + bh
    }
    if (i < steps.length - 1) {
      items.push(<ArrowV key={`${s.id}-a`} from={cur} to={cur + seg} x={cx} />)
      cur += seg
    }
  })
  const H = cur + top
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
      {items}
    </svg>
  )
}

/** 1.2 流程条：桌面横排 720，手机纵排 360。 */
export default function Flow({ spec }: { spec: FigureSpec }) {
  const narrow = useNarrow(720)
  const { steps, accent } = parse(spec)
  if (steps.length === 0) return null
  return narrow ? <Mobile steps={steps} accent={accent} /> : <Desktop steps={steps} accent={accent} />
}
