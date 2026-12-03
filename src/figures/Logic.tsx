import { useState } from 'react'
import type { ReactNode } from 'react'
import type { FigureSpec } from '../lib/figures'
import { useNarrow } from '../lib/figures'

type Pin = { label: string; note: string }
type Out = { label: string; pin: string }
type Row = { cba: string; out: number }

type Data = {
  body: string
  addresses: Pin[]
  enables: Pin[]
  outputs: Out[]
  truth: Row[]
  truthHead: string[]
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')

function isPin(v: unknown): v is Pin {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return typeof o.label === 'string' && (o.note === undefined || typeof o.note === 'string')
}

function isOut(v: unknown): v is Out {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return typeof o.label === 'string' && typeof o.pin === 'string'
}

function parse(spec: FigureSpec): Data {
  const pins = (v: unknown): Pin[] =>
    Array.isArray(v) ? v.filter(isPin).map((p) => ({ label: p.label, note: p.note ?? '' })) : []
  const outputs = Array.isArray(spec.outputs) ? spec.outputs.filter(isOut) : []
  const truth = Array.isArray(spec.truth)
    ? spec.truth.filter((r): r is Row => {
        if (!r || typeof r !== 'object') return false
        const o = r as Record<string, unknown>
        return (
          typeof o.cba === 'string' &&
          typeof o.out === 'number' &&
          Number.isInteger(o.out) &&
          o.out >= 0 &&
          o.out < outputs.length
        )
      })
    : []
  const truthHead = Array.isArray(spec.truthHead) ? spec.truthHead.map(str) : []
  return {
    body: str(spec.body),
    addresses: pins(spec.addresses),
    enables: pins(spec.enables),
    outputs,
    truth,
    truthHead,
  }
}

/** '/G2A' → G2A 加上划线；其余原样。 */
function Bar({ label }: { label: string }) {
  if (!label.startsWith('/')) return <>{label}</>
  return <tspan textDecoration="overline">{label.slice(1)}</tspan>
}

type Geo = {
  W: number
  H: number
  boxX: number
  boxW: number
  boxH: number
  inY: number[]
  fanTo: number
  fanY: number[]
  body: string
  bodyC: [number, number]
  outX: number
  outY: number[]
  lineTo: number
  dotX: number
  labelX: number
  labelSize: number
  bodySize: number
  pinX: number | null
}

/* 桌面：标签 x=404、脚号 x=430 起，故 viewBox 宽 450 以免压到右侧真值表。 */
const DESKTOP: Geo = {
  W: 450,
  H: 270,
  boxX: 8,
  boxW: 104,
  boxH: 32,
  inY: [20, 56, 92, 140, 176, 212],
  fanTo: 248,
  fanY: [42, 86, 130, 160, 190, 220],
  body: '250,14 372,34 372,226 250,250',
  bodyC: [311, 132],
  outX: 372,
  outY: [34, 60, 86, 112, 138, 164, 190, 216],
  lineTo: 390,
  dotX: 396,
  labelX: 404,
  labelSize: 11,
  bodySize: 11,
  pinX: 430,
}

/* 手机：译码体左移到 190–282，右侧留出 8 个圆点 + 9.5px 标签（x=304 起，右缘 < 350），省略脚号。 */
const MOBILE: Geo = {
  W: 360,
  H: 300,
  boxX: 6,
  boxW: 88,
  boxH: 32,
  inY: [24, 60, 96, 148, 184, 220],
  fanTo: 190,
  fanY: [50, 96, 142, 176, 210, 244],
  body: '190,24 282,44 282,236 190,268',
  bodyC: [236, 146],
  outX: 282,
  outY: [44, 70, 96, 122, 148, 174, 200, 226],
  lineTo: 292,
  dotX: 296,
  labelX: 304,
  labelSize: 9.5,
  bodySize: 9.5,
  pinX: null,
}

function Diagram({ g, d, active }: { g: Geo; d: Data; active: number | null }) {
  const inputs = [...d.addresses, ...d.enables].slice(0, g.inY.length)
  const right = g.boxX + g.boxW
  const nodes: ReactNode[] = []

  inputs.forEach((p, i) => {
    const y = g.inY[i]
    const cy = y + g.boxH / 2
    const isAddr = i < d.addresses.length
    nodes.push(
      <g key={`in-${i}`}>
        <rect className="bx" x={g.boxX} y={y} width={g.boxW} height={g.boxH} rx={6} />
        <text x={g.boxX + g.boxW / 2} y={cy} fontSize={11.5} textAnchor="middle"
          dominantBaseline="central">
          <Bar label={p.label} />
        </text>
        {isAddr && p.note && (
          <text className="mono" x={right + 4} y={y + 7} fontSize={9} dominantBaseline="central">
            {p.note}
          </text>
        )}
        <line className="ln" x1={right} y1={cy} x2={g.fanTo} y2={g.fanY[i]} strokeWidth={1.5} />
      </g>,
    )
  })

  return (
    <svg viewBox={`0 0 ${g.W} ${g.H}`} role="img" aria-hidden="true">
      <polygon className="bx-a" points={g.body} />
      <text className="mono" x={g.bodyC[0]} y={g.bodyC[1]} fontSize={g.bodySize} textAnchor="middle"
        dominantBaseline="central">
        {d.body}
      </text>
      {nodes}
      {d.outputs.slice(0, g.outY.length).map((o, i) => {
        const y = g.outY[i]
        return (
          <g key={`out-${i}`} data-out={i} className={active === i ? 'is-on' : ''}>
            <line className="ln" x1={g.outX} y1={y} x2={g.lineTo} y2={y} strokeWidth={1.5} />
            <circle className="ah" cx={g.dotX} cy={y} r={2.5} />
            <text className="mono" x={g.labelX} y={y} fontSize={g.labelSize}
              dominantBaseline="central">
              <tspan textDecoration="overline">{o.label}</tspan>
            </text>
            {g.pinX !== null && (
              <text className="mono muted" x={g.pinX} y={y} fontSize={9.5}
                dominantBaseline="central">
                {o.pin}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function Truth({ d, active, onHover, onPin }: {
  d: Data
  active: number | null
  onHover: (i: number | null) => void
  onPin: (i: number) => void
}) {
  return (
    <table className="truthtable">
      <thead>
        <tr>
          {d.truthHead.map((h, i) => (
            <th key={i} scope="col">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {d.truth.map((r, i) => {
          const o = d.outputs[r.out]
          return (
            <tr key={i} tabIndex={0} data-out={r.out} className={active === r.out ? 'is-on' : ''}
              onMouseEnter={() => onHover(r.out)} onFocus={() => onHover(r.out)}
              onMouseLeave={() => onHover(null)} onBlur={() => onHover(null)}
              onClick={() => onPin(r.out)}>
              <td>{r.cba}</td>
              <td><span style={{ textDecoration: 'overline' }}>{o.label}</span></td>
              <td>{o.pin}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** 4.2 74LS138 逻辑图 + 真值表联动：悬停/聚焦临时高亮，点击保持。 */
export default function Logic({ spec }: { spec: FigureSpec }) {
  const narrow = useNarrow(720)
  const [hover, setHover] = useState<number | null>(null)
  const [pinned, setPinned] = useState<number | null>(null)
  const d = parse(spec)
  if (d.outputs.length === 0) return null
  const active = hover ?? pinned
  const table = <Truth d={d} active={active} onHover={setHover} onPin={setPinned} />
  return (
    <div className="logic-fig">
      <Diagram g={narrow ? MOBILE : DESKTOP} d={d} active={active} />
      {narrow ? <div style={{ overflowX: 'auto' }}>{table}</div> : table}
    </div>
  )
}
