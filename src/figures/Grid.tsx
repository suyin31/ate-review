import type { FigureSpec } from '../lib/figures'
import { useNarrow } from '../lib/figures'

type Row = { label: string; cells: string[] }
type Mark = { row: number; col: number }
type Data = {
  colLabel?: string
  rowLabel?: string
  cols: string[]
  rows: Row[]
  mark?: Mark
  markLabel?: string
  note?: string
}

const MIN_N = 2
const MAX_N = 10
const MAX_ROWS = 6

const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)

function isRow(v: unknown, cols: number): v is Row {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (
    typeof o.label === 'string' &&
    Array.isArray(o.cells) &&
    o.cells.length === cols &&
    o.cells.every((c) => typeof c === 'string')
  )
}

function parseMark(v: unknown, rows: number, cols: number): Mark | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Record<string, unknown>
  const { row, col } = o
  if (typeof row !== 'number' || typeof col !== 'number') return undefined
  if (!Number.isInteger(row) || !Number.isInteger(col)) return undefined
  if (row < 0 || row >= rows || col < 0 || col >= cols) return undefined
  return { row, col }
}

function parse(spec: FigureSpec): Data | null {
  const cols = spec.cols
  if (!Array.isArray(cols) || cols.length < MIN_N || cols.length > MAX_N) return null
  if (!cols.every((c): c is string => typeof c === 'string')) return null
  if (!Array.isArray(spec.rows)) return null
  const rows = spec.rows.filter((r): r is Row => isRow(r, cols.length)).slice(0, MAX_ROWS)
  if (rows.length < MIN_N) return null
  return {
    colLabel: str(spec.colLabel),
    rowLabel: str(spec.rowLabel),
    cols,
    rows,
    mark: parseMark(spec.mark, rows.length, cols.length),
    markLabel: str(spec.markLabel),
    note: str(spec.note),
  }
}

const isMark = (m: Mark | undefined, r: number, c: number) => !!m && m.row === r && m.col === c

/** 估算 mono 文本宽度（CJK 按 1 字宽，其余 0.6 字宽）。 */
function monoWidth(s: string, fs: number): number {
  let w = 0
  for (const ch of s) w += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? fs : fs * 0.6
  return w
}

/* 桌面：格 44×38（6 列 36×32，7–8 列 30×28、字号 10.5，9–10 列 26×26、字号 10），格间距 2；行标题 + 格区整体在 720 画布内水平居中。 */
const D_W = 720
const D_GAP = 2
const D_FS_BASE = 10.5
const D_LABEL_GAP = 10

function Desktop({ d }: { d: Data }) {
  const n = d.cols.length
  const [D_CW, D_CH, D_CFS] = n > 8 ? [26, 26, 10] : n > 6 ? [30, 28, 10.5] : n > 5 ? [36, 32, 12] : [44, 38, 12]
  const D_FS = n > 8 ? 10 : D_FS_BASE
  const pitchX = D_CW + D_GAP
  const pitchY = D_CH + D_GAP
  const top = d.markLabel ? 40 : 26
  const axis = [d.rowLabel, d.colLabel].filter(Boolean).join(' \\ ')
  const gridW = d.cols.length * pitchX - D_GAP
  const labelW = Math.ceil(Math.max(monoWidth(axis, D_FS), ...d.rows.map((r) => monoWidth(r.label, D_FS)))) + D_LABEL_GAP
  const D_X0 = Math.round((D_W - labelW - gridW) / 2) + labelW
  const gridR = D_X0 + gridW
  const gridB = top + d.rows.length * pitchY - D_GAP
  const H = gridB + (d.note ? 30 : 10)
  return (
    <svg viewBox={`0 0 ${D_W} ${H}`} role="img" aria-hidden="true">
      {d.markLabel && (
        <text className="mono" x={gridR} y={top - 26} fontSize={D_FS} textAnchor="end"
          dominantBaseline="central" style={{ fill: 'var(--accent-blue)' }}>
          {d.markLabel}
        </text>
      )}
      {axis && (
        <text className="mono muted" x={D_X0 - D_LABEL_GAP} y={top - 8} fontSize={D_FS} textAnchor="end">
          {axis}
        </text>
      )}
      {d.cols.map((c, j) => (
        <text key={`c${j}`} className="mono" x={D_X0 + j * pitchX + D_CW / 2} y={top - 8}
          fontSize={D_FS} textAnchor="middle">
          {c}
        </text>
      ))}
      {d.rows.map((r, i) => {
        const y = top + i * pitchY
        return (
          <g key={`r${i}`}>
            <text className="mono" x={D_X0 - D_LABEL_GAP} y={y + D_CH / 2} fontSize={D_FS} textAnchor="end"
              dominantBaseline="central">
              {r.label}
            </text>
            {r.cells.map((v, j) => {
              const x = D_X0 + j * pitchX
              const on = isMark(d.mark, i, j)
              return (
                <g key={j}>
                  <rect className={on ? 'bx-a' : 'bx'} x={x} y={y} width={D_CW} height={D_CH}
                    style={on ? undefined : { strokeWidth: 1 }} />
                  <text className="mono" x={x + D_CW / 2} y={y + D_CH / 2} fontSize={D_CFS}
                    textAnchor="middle" dominantBaseline="central" fontWeight={on ? 600 : 400}
                    style={on ? { fill: 'var(--text-primary)' } : undefined}>
                    {v}
                  </text>
                </g>
              )
            })}
          </g>
        )
      })}
      {d.note && (
        <text className="mono muted" x={D_X0} y={gridB + 20} fontSize={D_FS} dominantBaseline="central">
          {d.note}
        </text>
      )}
    </svg>
  )
}

/* 手机：viewBox 宽 340，格 30×28，字号 11；行标题放格区左侧，放不下就省略；行标题 + 格区整体水平居中。 */
const M_W = 340
const M_PAD = 8
const M_CW = 30
const M_CH = 28
const M_GAP = 2
const M_FS = 11

function Mobile({ d }: { d: Data }) {
  const pitchX = M_CW + M_GAP
  const pitchY = M_CH + M_GAP
  const gridW = d.cols.length * pitchX - M_GAP
  const labelW = Math.ceil(Math.max(...d.rows.map((r) => monoWidth(r.label, M_FS)))) + 8
  const showRow = M_PAD + labelW + gridW + M_PAD <= M_W
  const lead = showRow ? labelW : 0
  const x0 = Math.round((M_W - lead - gridW) / 2) + lead
  const top = d.markLabel ? 38 : 24
  const gridR = x0 + gridW
  const gridB = top + d.rows.length * pitchY - M_GAP
  const H = gridB + (d.note ? 28 : 8)
  return (
    <div className="fig-scroll grid-scroll">
      <svg width={M_W} height={H} viewBox={`0 0 ${M_W} ${H}`} role="img" aria-hidden="true">
        {d.markLabel && (
          <text className="mono" x={gridR} y={top - 26} fontSize={M_FS} textAnchor="end"
            dominantBaseline="central" style={{ fill: 'var(--accent-blue)' }}>
            {d.markLabel}
          </text>
        )}
        {d.cols.map((c, j) => (
          <text key={`c${j}`} className="mono" x={x0 + j * pitchX + M_CW / 2} y={top - 8}
            fontSize={M_FS} textAnchor="middle">
            {c}
          </text>
        ))}
        {d.rows.map((r, i) => {
          const y = top + i * pitchY
          return (
            <g key={`r${i}`}>
              {showRow && (
                <text className="mono" x={x0 - 8} y={y + M_CH / 2} fontSize={M_FS} textAnchor="end"
                  dominantBaseline="central">
                  {r.label}
                </text>
              )}
              {r.cells.map((v, j) => {
                const x = x0 + j * pitchX
                const on = isMark(d.mark, i, j)
                return (
                  <g key={j}>
                    <rect className={on ? 'bx-a' : 'bx'} x={x} y={y} width={M_CW} height={M_CH}
                      style={on ? undefined : { strokeWidth: 1 }} />
                    <text className="mono" x={x + M_CW / 2} y={y + M_CH / 2} fontSize={M_FS}
                      textAnchor="middle" dominantBaseline="central" fontWeight={on ? 600 : 400}
                      style={on ? { fill: 'var(--text-primary)' } : undefined}>
                      {v}
                    </text>
                  </g>
                )
              })}
            </g>
          )
        })}
        {d.note && (
          <text className="mono muted" x={M_PAD} y={gridB + 18} fontSize={10.5} dominantBaseline="central">
            {d.note}
          </text>
        )}
      </svg>
    </div>
  )
}

/** 2.4 映射网格：桌面 720，手机 340 横滚。 */
export default function Grid({ spec }: { spec: FigureSpec }) {
  const narrow = useNarrow(720)
  const d = parse(spec)
  if (!d) return null
  return narrow ? <Mobile d={d} /> : <Desktop d={d} />
}
