import type { FigureSpec } from '../lib/figures'
import { useNarrow } from '../lib/figures'

type Action = { n: string; label: string; accent?: boolean }
type Signal = {
  name: string
  kind: 'digital' | 'ramp'
  riseAt: string
  fallAt?: string
  settleAt?: string
  accent?: boolean
}
type Marker = { at: string; label: string; kind: string }
type Data = { actions: Action[]; signals: Signal[]; markers: Marker[] }

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : null
const optStr = (v: unknown) => v === undefined || typeof v === 'string'
const optBool = (v: unknown) => v === undefined || typeof v === 'boolean'

function isAction(v: unknown): v is Action {
  const o = obj(v)
  return !!o && typeof o.n === 'string' && typeof o.label === 'string' && optBool(o.accent)
}

function isSignal(v: unknown): v is Signal {
  const o = obj(v)
  return (
    !!o &&
    typeof o.name === 'string' &&
    (o.kind === 'digital' || o.kind === 'ramp') &&
    typeof o.riseAt === 'string' &&
    optStr(o.fallAt) &&
    optStr(o.settleAt) &&
    optBool(o.accent)
  )
}

function isMarker(v: unknown): v is Marker {
  const o = obj(v)
  return !!o && typeof o.at === 'string' && typeof o.label === 'string' && typeof o.kind === 'string'
}

const MAX_ACTIONS = 7
const MAX_SIGNALS = 3
const MAX_MARKERS = 3

function parse(spec: FigureSpec): Data {
  const list = <T,>(v: unknown, g: (x: unknown) => x is T, max: number): T[] =>
    Array.isArray(v) ? v.filter(g).slice(0, max) : []
  const actions = list(spec.actions, isAction, MAX_ACTIONS)
  const known = new Set(actions.map((a) => a.n))
  return {
    actions,
    // riseAt 找不到对应动作的信号整条忽略；markers 同理。
    signals: list(spec.signals, isSignal, MAX_SIGNALS).filter((s) => known.has(s.riseAt)),
    markers: list(spec.markers, isMarker, MAX_MARKERS).filter((m) => known.has(m.at)),
  }
}

/** 当前讲的信号：显式 accent 优先；都没写时，取 riseAt 落在 accent 动作上的信号。 */
function accentSet(d: Data): Set<string> {
  const explicit = d.signals.filter((s) => s.accent)
  if (explicit.length > 0) return new Set(explicit.map((s) => s.name))
  const hot = new Set(d.actions.filter((a) => a.accent).map((a) => a.n))
  return new Set(d.signals.filter((s) => hot.has(s.riseAt)).map((s) => s.name))
}

const markerColor = (m: Marker) => (m.kind === 'accent' ? 'var(--accent-blue)' : 'var(--text-secondary)')

/** 粗估 mono 文本宽度：ASCII 0.6em，其余（中文等）1em。 */
function textWidth(s: string, size: number): number {
  let w = 0
  for (const ch of s) w += ch.charCodeAt(0) < 128 ? 0.6 : 1
  return w * size
}

/**
 * 波形折线。digital：riseAt 跳高、fallAt（在 riseAt 之后才算）跳低；
 * ramp：riseAt 起斜升、settleAt 处到高电平（缺省则一路斜升到 x1）。
 */
function wavePoints(
  s: Signal,
  high: number,
  low: number,
  xc: (n: string) => number | null,
  x0: number,
  x1: number,
): string | null {
  const r = xc(s.riseAt)
  if (r === null) return null
  const p: [number, number][] = [[x0, low], [r, low]]
  if (s.kind === 'digital') {
    p.push([r, high])
    const f = s.fallAt === undefined ? null : xc(s.fallAt)
    if (f !== null && f > r) p.push([f, high], [f, low], [x1, low])
    else p.push([x1, high])
  } else {
    const st = s.settleAt === undefined ? null : xc(s.settleAt)
    if (st !== null && st > r) p.push([st, high], [x1, high])
    else p.push([x1, high])
  }
  return p.map(([x, y]) => `${x},${y}`).join(' ')
}

/** 同一时刻的多个 marker 标签纵向错开，返回每条的行号与最大行数。 */
function stackMarkers(markers: Marker[], xc: (n: string) => number | null) {
  const seen = new Map<number, number>()
  const rows = markers.map((m) => {
    const x = xc(m.at) ?? 0
    const r = seen.get(x) ?? 0
    seen.set(x, r + 1)
    return r
  })
  return { rows, depth: Math.max(0, ...seen.values()) }
}

/* ── 桌面：720 ── */
const D_W = 720
const AX0 = 22
const AY = 20
const AH = 40
const AGAP = 10
const NAME_X = 16
const NAME_SIZE = 10.5
const PLOT_X0 = 76
const PLOT_X1 = 700
const WAVE_TOP = AY + AH + 34
const LANE_H = 46
const MARK_SIZE = 10
const MARK_LINE = 13
const EDGE = 6

function Desktop(d: Data) {
  const { actions, signals, markers } = d
  const k = actions.length
  const aw = (D_W - AX0 * 2 - AGAP * (k - 1)) / k
  const ax = (i: number) => AX0 + i * (aw + AGAP)

  // 绘图区起点：默认 76；动作多时让位给首个动作中心，但始终在最长信号名右侧 8px 以外。
  const nameRight = NAME_X + Math.max(0, ...signals.map((s) => textWidth(s.name, NAME_SIZE)))
  const firstCenter = ax(0) + aw / 2
  const x0 = Math.max(nameRight + 8, Math.min(PLOT_X0, firstCenter - 12))
  const x1 = PLOT_X1
  const centers = new Map(actions.map((a, i) => [a.n, ax(i) + aw / 2]))
  const xc = (n: string) => {
    const c = centers.get(n)
    return c === undefined ? null : Math.min(x1 - EDGE, Math.max(x0 + EDGE, c))
  }

  const waveBottom = WAVE_TOP + signals.length * LANE_H
  const { rows, depth } = stackMarkers(markers, xc)
  const labelY0 = waveBottom + 22
  const axisY = depth > 0 ? labelY0 + (depth - 1) * MARK_LINE + 18 : waveBottom + 14
  const H = axisY + 18
  const hot = accentSet(d)

  return (
    <svg viewBox={`0 0 ${D_W} ${H}`} role="img" aria-hidden="true">
      {actions.map((a, i) => {
        const x = ax(i)
        return (
          <g key={`a-${a.n}`}>
            <rect className={a.accent ? 'bx-a' : 'bx'} x={x} y={AY} width={aw} height={AH} rx={8} />
            <text className="mono" x={x + 9} y={AY + 14} fontSize={10}
              style={a.accent ? { fill: 'var(--accent-blue)' } : undefined}>
              {a.n}
            </text>
            <text x={x + aw / 2} y={AY + AH / 2 + 4} fontSize={11.5} textAnchor="middle" dominantBaseline="central">
              {a.label}
            </text>
          </g>
        )
      })}

      {markers.map((m, i) => {
        const x = xc(m.at)
        if (x === null) return null
        const c = markerColor(m)
        return (
          <g key={`m-${i}`}>
            <line x1={x} y1={WAVE_TOP - 10} x2={x} y2={waveBottom + 10} strokeWidth={1} strokeDasharray="4 3"
              style={{ stroke: c }} />
            <text className="mono" x={x} y={labelY0 + rows[i] * MARK_LINE} fontSize={MARK_SIZE} textAnchor="middle"
              dominantBaseline="central" style={{ fill: c }}>
              {m.label}
            </text>
          </g>
        )
      })}

      {signals.map((s, i) => {
        const top = WAVE_TOP + i * LANE_H
        const pts = wavePoints(s, top + 12, top + 34, xc, x0, x1)
        if (!pts) return null
        const on = hot.has(s.name)
        return (
          <g key={`s-${i}`}>
            <text className="mono" x={NAME_X} y={top + 23} fontSize={NAME_SIZE} dominantBaseline="central"
              style={on ? { fill: 'var(--accent-blue)' } : undefined}>
              {s.name}
            </text>
            <polyline className={`${on ? 'ln-a' : 'ln'} wave-sig`} points={pts} />
          </g>
        )
      })}

      <line x1={x0} y1={axisY} x2={x1 - 50} y2={axisY} strokeWidth={1} style={{ stroke: 'var(--border-strong)' }} />
      <text className="mono" x={x1} y={axisY} fontSize={10} textAnchor="end" dominantBaseline="central">
        时间 →
      </text>
    </svg>
  )
}

/* ── 手机：360 纵向动作列表 + 320 横滚波形 ── */
const M_W = 360
const ROW_X = 20
const ROW_H = 36
const ROW_GAP = 4
const RING_R = 9
const RING_CX = ROW_X + RING_R + 1
const LABEL_X = 48
const MINI_W = 320
const M_NAME_X = 8
const M_NAME_SIZE = 11
const M_X0 = 64
const M_X1 = 312
const M_PAD = 10
const M_TOP = 14
const M_LANE = 40
const M_MARK_GAP = 44

function Mobile(d: Data) {
  const { actions, signals, markers } = d
  const k = actions.length
  const listH = k * ROW_H + (k - 1) * ROW_GAP

  const nameRight = M_NAME_X + Math.max(0, ...signals.map((s) => textWidth(s.name, M_NAME_SIZE)))
  const x0 = Math.max(M_X0, nameRight + 8)
  const x1 = M_X1
  const step = k > 1 ? (x1 - x0 - M_PAD * 2) / (k - 1) : 0
  const centers = new Map(actions.map((a, i) => [a.n, k > 1 ? x0 + M_PAD + i * step : (x0 + x1) / 2]))
  const xc = (n: string) => centers.get(n) ?? null

  const waveBottom = M_TOP + signals.length * M_LANE
  // 标签空间不够（与上一个已画标签相距不足 44px，或同一时刻重复）时只画虚线。
  let lastLabel = -Infinity
  const showLabel = markers.map((m) => {
    const x = xc(m.at) ?? 0
    if (x - lastLabel < M_MARK_GAP) return false
    lastLabel = x
    return true
  })
  const hasLabels = showLabel.some(Boolean)
  const labelY = waveBottom + 20
  const axisY = (hasLabels ? labelY : waveBottom) + 16
  const tickY = axisY + 14
  const H = tickY + 12
  const hot = accentSet(d)

  return (
    <div>
      <svg viewBox={`0 0 ${M_W} ${listH}`} role="img" aria-hidden="true">
        {actions.map((a, i) => {
          const cy = i * (ROW_H + ROW_GAP) + ROW_H / 2
          return (
            <g key={`a-${a.n}`}>
              <circle cx={RING_CX} cy={cy} r={RING_R} strokeWidth={1.4}
                style={a.accent
                  ? { fill: 'var(--accent-blue-bg)', stroke: 'var(--accent-blue)' }
                  : { fill: 'var(--bg-card)', stroke: 'var(--border-strong)' }} />
              <text className="mono" x={RING_CX} y={cy} fontSize={10} textAnchor="middle"
                dominantBaseline="central" style={a.accent ? { fill: 'var(--accent-blue)' } : undefined}>
                {a.n}
              </text>
              <text x={LABEL_X} y={cy} fontSize={13} dominantBaseline="central">
                {a.label}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="fig-scroll wave-scroll" style={{ marginTop: 16 }}>
        <svg width={MINI_W} height={H} viewBox={`0 0 ${MINI_W} ${H}`} role="img" aria-hidden="true">
          {markers.map((m, i) => {
            const x = xc(m.at)
            if (x === null) return null
            const c = markerColor(m)
            return (
              <g key={`m-${i}`}>
                <line x1={x} y1={M_TOP - 10} x2={x} y2={waveBottom + 8} strokeWidth={1} strokeDasharray="4 3"
                  style={{ stroke: c }} />
                {showLabel[i] && (
                  <text className="mono" x={x} y={labelY} fontSize={10} textAnchor="middle"
                    dominantBaseline="central" style={{ fill: c }}>
                    {m.label}
                  </text>
                )}
              </g>
            )
          })}

          {signals.map((s, i) => {
            const top = M_TOP + i * M_LANE
            const pts = wavePoints(s, top + 8, top + 28, xc, x0, x1)
            if (!pts) return null
            const on = hot.has(s.name)
            return (
              <g key={`s-${i}`}>
                <text className="mono" x={M_NAME_X} y={top + 18} fontSize={M_NAME_SIZE} dominantBaseline="central"
                  style={on ? { fill: 'var(--accent-blue)' } : undefined}>
                  {s.name}
                </text>
                <polyline className={`${on ? 'ln-a' : 'ln'} wave-sig`} points={pts} />
              </g>
            )
          })}

          <line x1={x0} y1={axisY} x2={x1} y2={axisY} strokeWidth={1} style={{ stroke: 'var(--border-strong)' }} />
          {actions.map((a) => {
            const x = xc(a.n)
            return x === null ? null : (
              <text key={`t-${a.n}`} className="mono muted" x={x} y={tickY} fontSize={10} textAnchor="middle"
                dominantBaseline="central">
                {a.n}
              </text>
            )
          })}
        </svg>
      </div>
    </div>
  )
}

/** wave 时序图：动作条 + 信号波形 + 采样时刻。桌面 720 横排，手机纵向列表 + 320 横滚波形。 */
export default function Wave({ spec }: { spec: FigureSpec }) {
  const narrow = useNarrow(720)
  const data = parse(spec)
  if (data.actions.length < 2 || data.signals.length === 0) return null
  return narrow ? <Mobile {...data} /> : <Desktop {...data} />
}
