import { useEffect, useState } from 'react'
import type { FigureSpec } from '../lib/figures'
import { useNarrow } from '../lib/figures'

type Axis = { min: number; max: number; unit: string; label: string }
type Limits = { lsl: number; usl: number }
type Series = {
  key: string
  label: string
  mu: number
  sigma: number
  cp: number
  cpk: number
  hint?: string
}
type Data = { axis: Axis; limits: Limits; series: Series[]; note: string }

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const str = (v: unknown): v is string => typeof v === 'string'

function isSeries(v: unknown): v is Series {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (
    str(o.key) && str(o.label) && num(o.mu) && num(o.sigma) && o.sigma > 0 &&
    num(o.cp) && num(o.cpk) && (o.hint === undefined || str(o.hint))
  )
}

function parse(spec: FigureSpec): Data | null {
  const a = spec.axis as Record<string, unknown> | undefined
  const l = spec.spec as Record<string, unknown> | undefined
  if (!a || !l || !num(a.min) || !num(a.max) || a.max <= a.min) return null
  if (!num(l.lsl) || !num(l.usl)) return null
  const series = Array.isArray(spec.series) ? spec.series.filter(isSeries) : []
  if (series.length === 0) return null
  return {
    axis: { min: a.min, max: a.max, unit: str(a.unit) ? a.unit : '', label: str(a.label) ? a.label : '' },
    limits: { lsl: l.lsl, usl: l.usl },
    series,
    note: str(spec.note) ? spec.note : '',
  }
}

/** 小数位数（取原始 JSON 数值的书写精度）。 */
function decimals(v: number): number {
  const s = String(v)
  const i = s.indexOf('.')
  return i < 0 ? 0 : s.length - i - 1
}

const N_POINTS = 80
const FADE_MS = 160
const MONO = { fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums' } as const

type Layout = {
  W: number
  H: number
  x0: number
  x1: number
  base: number
  peak: number
  limTop: number
  labelY: number
  muTop: number
  muLabelY: number
  noteY: number
  readX: number
  readY: number
  barY: number
  full: boolean
}

const DESKTOP: Layout = {
  W: 720, H: 300, x0: 40, x1: 700, base: 250, peak: 30,
  limTop: 40, labelY: 34, muTop: 24, muLabelY: 18,
  noteY: 12, readX: 700, readY: 12, barY: 262, full: true,
}

const MOBILE: Layout = {
  W: 330, H: 230, x0: 16, x1: 314, base: 190, peak: 62,
  limTop: 56, labelY: 50, muTop: 56, muLabelY: 50,
  noteY: 12, readX: 314, readY: 28, barY: 200, full: false,
}

function Chart({ d, L, s, fade }: { d: Data; L: Layout; s: Series; fade: boolean }) {
  const { axis, limits } = d
  const X = (v: number) => L.x0 + ((v - axis.min) / (axis.max - axis.min)) * (L.x1 - L.x0)
  const amp = L.base - L.peak

  const pts: string[] = []
  for (let i = 0; i < N_POINTS; i++) {
    const v = axis.min + ((axis.max - axis.min) * i) / (N_POINTS - 1)
    const z = (v - s.mu) / s.sigma
    pts.push(`${X(v).toFixed(2)},${(L.base - amp * Math.exp(-0.5 * z * z)).toFixed(2)}`)
  }
  const fill = `${pts.join(' ')} ${L.x1},${L.base} ${L.x0},${L.base}`

  const dp = Math.max(decimals(axis.min), decimals(axis.max), decimals(limits.lsl), decimals(limits.usl))
  const f = 10 ** dp
  const mid = Math.ceil(Number((((axis.min + axis.max) / 2) * f).toFixed(6))) / f
  const labeled = [axis.min, limits.lsl, mid, limits.usl, axis.max]
  const ticks = [...labeled, s.mu]

  const fadeStyle = { opacity: fade ? 0 : 1, transition: `opacity ${FADE_MS}ms ease` }
  const muted = { fill: 'var(--text-muted)' }
  const sec = { fill: 'var(--text-secondary)' }
  const lo = X(s.mu - 3 * s.sigma)
  const hi = X(s.mu + 3 * s.sigma)

  return (
    <svg viewBox={`0 0 ${L.W} ${L.H}`} role="img" aria-hidden="true">
      {/* 左上 note，右上读数 */}
      <text x={L.x0} y={L.noteY} fontSize={10.5} dominantBaseline="central" style={{ ...MONO, ...muted }}>
        {d.note}
      </text>
      <text x={L.readX} y={L.readY} fontSize={11} textAnchor="end" dominantBaseline="central"
        style={{ ...MONO, fill: 'var(--text-primary)', ...fadeStyle }}>
        {`Cp ${s.cp.toFixed(2)} · Cpk ${s.cpk.toFixed(2)}`}
      </text>

      {/* 曲线 + 填充 */}
      <g style={fadeStyle}>
        <polygon points={fill} style={{ fill: 'var(--accent-blue-bg)', opacity: 0.7, stroke: 'none' }} />
        <polyline points={pts.join(' ')}
          style={{ fill: 'none', stroke: 'var(--accent-blue)', strokeWidth: 2, strokeLinejoin: 'round' }} />
      </g>

      {/* 基线与刻度 */}
      <line x1={L.x0} y1={L.base} x2={L.x1} y2={L.base} style={{ stroke: 'var(--text-secondary)', strokeWidth: 1 }} />
      {ticks.map((v, i) => (
        <line key={`t${i}`} x1={X(v)} y1={L.base} x2={X(v)} y2={L.base + 4}
          style={{ stroke: 'var(--text-secondary)', strokeWidth: 1, ...(i === ticks.length - 1 ? fadeStyle : null) }} />
      ))}
      {L.full &&
        labeled.map((v, i) => (
          <text key={`n${i}`} x={X(v)} y={L.base + 42} fontSize={9.5} textAnchor="middle"
            dominantBaseline="central" style={{ ...MONO, ...muted }}>
            {v.toFixed(dp)}
            {i === labeled.length - 1 && axis.unit ? ` ${axis.unit}` : ''}
          </text>
        ))}

      {/* LSL / USL */}
      {([['LSL', limits.lsl], ['USL', limits.usl]] as const).map(([name, v]) => (
        <g key={name}>
          <line x1={X(v)} y1={L.limTop} x2={X(v)} y2={L.base}
            style={{ stroke: 'var(--danger)', strokeWidth: 1.2, strokeDasharray: '4 3' }} />
          <text x={X(v)} y={L.labelY} fontSize={10.5} textAnchor="middle" dominantBaseline="central"
            style={{ ...MONO, fill: 'var(--danger)' }}>
            {name}
          </text>
        </g>
      ))}

      {/* μ 与 ±3σ */}
      <g style={fadeStyle}>
        <line x1={X(s.mu)} y1={L.muTop} x2={X(s.mu)} y2={L.base}
          style={{ stroke: 'var(--text-secondary)', strokeWidth: 1, strokeDasharray: '6 3 1.5 3' }} />
        <text x={X(s.mu) + 6} y={L.muLabelY} fontSize={10.5} textAnchor="start" dominantBaseline="central"
          style={{ ...MONO, ...sec }}>
          μ
        </text>
        <line x1={lo} y1={L.barY} x2={hi} y2={L.barY} style={{ stroke: 'var(--warn)', strokeWidth: 3 }} />
        {L.full && (
          <text x={(lo + hi) / 2} y={L.barY + 14} fontSize={10.5} textAnchor="middle" dominantBaseline="central"
            style={{ ...MONO, fill: 'var(--warn)' }}>
            6σ
          </text>
        )}
      </g>

      {L.full && axis.label && (
        <text x={L.x1} y={L.barY + 14} fontSize={10} textAnchor="end" dominantBaseline="central"
          style={{ ...MONO, ...muted }}>
          {`${axis.label} →`}
        </text>
      )}
    </svg>
  )
}

/** 5.4 Cp/Cpk 分布图：分段切换 series，桌面 720×300，手机 330×230。 */
export default function Dist({ spec }: { spec: FigureSpec }) {
  const narrow = useNarrow(720)
  const d = parse(spec)
  const first = d?.series[0].key ?? ''
  const [active, setActive] = useState(first)
  const [shown, setShown] = useState(first)
  const [fade, setFade] = useState(false)

  useEffect(() => {
    if (active === shown) {
      setFade(false)
      return
    }
    setFade(true)
    const t = window.setTimeout(() => {
      setShown(active)
      setFade(false)
    }, FADE_MS)
    return () => window.clearTimeout(t)
  }, [active, shown])

  if (!d) return null
  const s = d.series.find((x) => x.key === shown) ?? d.series[0]

  return (
    <div className="dist-fig">
      <div className="seg" role="group">
        {d.series.map((x) => (
          <button key={x.key} type="button" aria-pressed={x.key === active} title={x.hint}
            onClick={() => setActive(x.key)}>
            {x.label}
          </button>
        ))}
      </div>
      <Chart d={d} L={narrow ? MOBILE : DESKTOP} s={s} fade={fade} />
    </div>
  )
}
