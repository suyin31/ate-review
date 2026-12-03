import type { ReactNode } from 'react'
import type { FigureSpec } from '../lib/figures'
import { useNarrow } from '../lib/figures'

type Layer = { id: string; label: string; note?: string; warn?: boolean }

function isLayer(v: unknown): v is Layer {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    typeof o.label === 'string' &&
    (o.note === undefined || typeof o.note === 'string') &&
    (o.warn === undefined || typeof o.warn === 'boolean')
  )
}

const MIN_LAYERS = 2
const MAX_LAYERS = 8
const MAX_ACCENT = 2

function parse(spec: FigureSpec): { layers: Layer[]; accent: Set<string> } {
  const layers = Array.isArray(spec.layers) ? spec.layers.filter(isLayer).slice(0, MAX_LAYERS) : []
  const accent = new Set(
    Array.isArray(spec.accent)
      ? spec.accent.filter((a): a is string => typeof a === 'string').slice(0, MAX_ACCENT)
      : [],
  )
  return { layers, accent }
}

const noteFill = (l: Layer) => (l.warn ? 'var(--warn)' : 'var(--text-muted)')

function Desktop({ layers, accent }: { layers: Layer[]; accent: Set<string> }) {
  const W = 720
  const top = 8
  const x = 16
  const w = 560
  const h = 44
  const gap = 14
  const labelX = 32
  const noteX = 560
  const n = layers.length
  const H = top + n * h + (n - 1) * gap + top
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
      {layers.map((l, i) => {
        const y = top + i * (h + gap)
        const cy = y + h / 2
        return (
          <g key={l.id}>
            <rect className={accent.has(l.id) ? 'bx-a' : 'bx'} x={x} y={y} width={w} height={h} rx={8} />
            <text x={labelX} y={cy} fontSize={12.5} dominantBaseline="central">
              {l.label}
            </text>
            {l.note && (
              <text className="mono" x={noteX} y={cy} fontSize={10.5} textAnchor="end"
                dominantBaseline="central" style={{ fill: noteFill(l) }}>
                {l.note}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function Mobile({ layers, accent }: { layers: Layer[]; accent: Set<string> }) {
  const W = 360
  const top = 8
  const x = 20
  const w = 320
  const gap = 10
  const textX = 34

  const items: ReactNode[] = []
  let cur = top
  layers.forEach((l, i) => {
    const y = cur
    const h = l.note ? 56 : 44
    items.push(
      <g key={l.id}>
        <rect className={accent.has(l.id) ? 'bx-a' : 'bx'} x={x} y={y} width={w} height={h} rx={10} />
        <text x={textX} y={l.note ? y + 20 : y + h / 2} fontSize={13} dominantBaseline="central">
          {l.label}
        </text>
        {l.note && (
          <text x={textX} y={y + 40} fontSize={11} dominantBaseline="central"
            style={{ fill: noteFill(l) }}>
            {l.note}
          </text>
        )}
      </g>,
    )
    cur = y + h
    if (i < layers.length - 1) cur += gap
  })
  const H = cur + top
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
      {items}
    </svg>
  )
}

/** 2.1 分层图：桌面 720 纵向层框，手机 360 重排（note 换行到 label 下方）。 */
export default function Stack({ spec }: { spec: FigureSpec }) {
  const narrow = useNarrow(720)
  const { layers, accent } = parse(spec)
  if (layers.length < MIN_LAYERS) return null
  return narrow ? <Mobile layers={layers} accent={accent} /> : <Desktop layers={layers} accent={accent} />
}
