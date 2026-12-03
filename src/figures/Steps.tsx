import type { FigureSpec } from '../lib/figures'
import { useNarrow } from '../lib/figures'

type Step = { n: string; label: string; accent?: boolean }
type Signal = { name: string; riseAt: string; settleAt?: string }
type Marker = { at: string; label: string; kind: string }

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : null

function isStep(v: unknown): v is Step {
  const o = obj(v)
  return (
    !!o &&
    typeof o.n === 'string' &&
    typeof o.label === 'string' &&
    (o.accent === undefined || typeof o.accent === 'boolean')
  )
}

function isSignal(v: unknown): v is Signal {
  const o = obj(v)
  return (
    !!o &&
    typeof o.name === 'string' &&
    typeof o.riseAt === 'string' &&
    (o.settleAt === undefined || typeof o.settleAt === 'string')
  )
}

function isMarker(v: unknown): v is Marker {
  const o = obj(v)
  return !!o && typeof o.at === 'string' && typeof o.label === 'string' && typeof o.kind === 'string'
}

type Data = { steps: Step[]; signals: Signal[]; markers: Marker[] }

function parse(spec: FigureSpec): Data {
  const list = <T,>(v: unknown, g: (x: unknown) => x is T): T[] => (Array.isArray(v) ? v.filter(g) : [])
  return {
    steps: list(spec.steps, isStep),
    signals: list(spec.signals, isSignal),
    markers: list(spec.markers, isMarker),
  }
}

const markerColor = (m: Marker) => (m.kind === 'accent' ? 'var(--accent-blue)' : 'var(--text-secondary)')

/** 每条信号的高/低电平 y：第 0 条为 EN 行，第 1 条为 VOUT 行。 */
type Rows = { high: number; low: number }[]

/** 波形折线：低电平 → riseAt 处跳变（无 settleAt）或斜升到 settleAt（有 settleAt）→ 高电平。 */
function wavePoints(
  s: Signal,
  row: { high: number; low: number },
  cx: (n: string) => number | null,
  x0: number,
  x1: number,
  inset: number,
): string | null {
  const r = cx(s.riseAt)
  if (r === null) return null
  if (s.settleAt === undefined) {
    return `${x0},${row.low} ${r},${row.low} ${r},${row.high} ${x1},${row.high}`
  }
  const st = cx(s.settleAt)
  if (st === null) return null
  return `${x0},${row.low} ${r + inset},${row.low} ${st - inset},${row.high} ${x1},${row.high}`
}

/* ── 桌面：720 × 226 ── */
const D_W = 720
const D_H = 226
const X0 = 22
const BW = 88
const GAP = 10
const BY = 20
const BH = 44
const HEAD_HALF = 3.5
const D_ROWS: Rows = [
  { high: 112, low: 128 },
  { high: 130, low: 146 },
]

/** 步骤间 8px 箭头：线离前框 3px 起，7px 实心箭头尖端离后框 2px。 */
function ArrowH({ from, to, y }: { from: number; to: number; y: number }) {
  const x1 = from + 3
  const tip = to - 2
  const base = tip - 4
  return (
    <g>
      <line className="ln" x1={x1} y1={y} x2={base + 0.5} y2={y} />
      <polygon className="ah" points={`${base},${y - HEAD_HALF} ${tip},${y} ${base},${y + HEAD_HALF}`} />
    </g>
  )
}

function Desktop({ steps, signals, markers }: Data) {
  const bx = (i: number) => X0 + i * (BW + GAP)
  const centers = new Map(steps.map((s, i) => [s.n, bx(i) + BW / 2]))
  const cx = (n: string) => centers.get(n) ?? null
  const first = bx(0) + BW / 2
  const last = bx(steps.length - 1) + BW / 2
  return (
    <svg viewBox={`0 0 ${D_W} ${D_H}`} role="img" aria-hidden="true">
      {steps.map((s, i) => {
        const x = bx(i)
        return (
          <g key={s.n}>
            <rect className={s.accent ? 'bx-a' : 'bx'} x={x} y={BY} width={BW} height={BH} rx={8} />
            <text className="mono" x={x + 9} y={BY + 15} fontSize={10}>
              {s.n}
            </text>
            <text x={x + BW / 2} y={BY + 33} fontSize={11.5} textAnchor="middle">
              {s.label}
            </text>
            {i < steps.length - 1 && <ArrowH from={x + BW} to={bx(i + 1)} y={BY + BH / 2} />}
          </g>
        )
      })}

      {markers.map((m) => {
        const x = cx(m.at)
        if (x === null) return null
        const c = markerColor(m)
        return (
          <g key={`m-${m.at}-${m.label}`}>
            <line x1={x} y1={84} x2={x} y2={162} strokeWidth={1} strokeDasharray="4 3" style={{ stroke: c }} />
            <text className="mono" x={x} y={174} fontSize={10} textAnchor="middle" dominantBaseline="central"
              style={{ fill: c }}>
              {m.label}
            </text>
          </g>
        )
      })}

      {signals.slice(0, D_ROWS.length).map((s, i) => {
        const row = D_ROWS[i]
        const pts = wavePoints(s, row, cx, first, last, 6)
        if (!pts) return null
        return (
          <g key={`s-${s.name}`}>
            <text className="mono" x={first} y={row.low - 10} fontSize={10} dominantBaseline="central">
              {s.name}
            </text>
            <polyline className="ln" points={pts} strokeLinejoin="round" />
          </g>
        )
      })}

      <line x1={first} y1={190} x2={last} y2={190} strokeWidth={1} style={{ stroke: 'var(--border-strong)' }} />
      <text className="mono" x={last + 6} y={190} fontSize={10} dominantBaseline="central">
        时间 →
      </text>
    </svg>
  )
}

/* ── 手机：360 × H 纵排列表 + 320 × 90 迷你波形 ── */
const M_W = 360
const M_TOP = 4
const ROW = 38
const R = 9
const CX = 26
const MINI_W = 320
const MINI_H = 90
const MINI_PAD = 20
const M_ROWS: Rows = [
  { high: 22, low: 36 },
  { high: 50, low: 64 },
]

function Mobile({ steps, signals, markers }: Data) {
  const cy = (i: number) => M_TOP + ROW / 2 + i * ROW
  const H = M_TOP * 2 + steps.length * ROW
  const step = steps.length > 1 ? (MINI_W - MINI_PAD * 2) / (steps.length - 1) : 0
  const centers = new Map(steps.map((s, i) => [s.n, MINI_PAD + i * step]))
  const cx = (n: string) => centers.get(n) ?? null
  const first = MINI_PAD
  const last = MINI_PAD + (steps.length - 1) * step
  return (
    <div>
      <svg viewBox={`0 0 ${M_W} ${H}`} role="img" aria-hidden="true">
        {steps.map((s, i) => {
          const y = cy(i)
          return (
            <g key={s.n}>
              {i < steps.length - 1 && (
                <line x1={CX} y1={y + R + 3} x2={CX} y2={cy(i + 1) - R - 3} strokeWidth={1}
                  style={{ stroke: 'var(--border-strong)' }} />
              )}
              <circle cx={CX} cy={y} r={R} strokeWidth={1.4}
                style={s.accent
                  ? { fill: 'var(--accent-blue-bg)', stroke: 'var(--accent-blue)' }
                  : { fill: 'var(--bg-card)', stroke: 'var(--border-strong)' }} />
              <text className="mono" x={CX} y={y} fontSize={10} textAnchor="middle" dominantBaseline="central"
                style={s.accent ? { fill: 'var(--accent-blue)' } : undefined}>
                {s.n}
              </text>
              <text x={CX + R + 12} y={y} fontSize={13} dominantBaseline="central">
                {s.label}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="fig-scroll" style={{ marginTop: 18, overflowX: 'auto' }}>
        <svg width={MINI_W} height={MINI_H} viewBox={`0 0 ${MINI_W} ${MINI_H}`} role="img" aria-hidden="true">
          {markers.slice(0, 2).map((m) => {
            const x = cx(m.at)
            if (x === null) return null
            const c = markerColor(m)
            return (
              <g key={`m-${m.at}-${m.label}`}>
                <line x1={x} y1={8} x2={x} y2={72} strokeWidth={1} strokeDasharray="4 3" style={{ stroke: c }} />
                <text className="mono" x={x} y={82} fontSize={9.5} textAnchor="middle" dominantBaseline="central"
                  style={{ fill: c }}>
                  {m.label}
                </text>
              </g>
            )
          })}
          {signals.slice(0, M_ROWS.length).map((s, i) => {
            const row = M_ROWS[i]
            const pts = wavePoints(s, row, cx, first, last, 4)
            if (!pts) return null
            return (
              <g key={`s-${s.name}`}>
                <text className="mono" x={first} y={row.low - 9} fontSize={9.5} dominantBaseline="central">
                  {s.name}
                </text>
                <polyline className="ln" points={pts} strokeLinejoin="round" />
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}

/** 1.7 步骤条 + 时序示意：桌面横排 720，手机纵排 360。 */
export default function Steps({ spec }: { spec: FigureSpec }) {
  const narrow = useNarrow(720)
  const data = parse(spec)
  if (data.steps.length === 0) return null
  return narrow ? <Mobile {...data} /> : <Desktop {...data} />
}
