import { useEffect, useRef, useState } from 'react'
import type { FigureSpec } from '../lib/figures'

type Row = { label: string; cells: string[]; warn?: boolean }

const MIN_ROWS = 2
const MAX_ROWS = 8

function isRow(v: unknown, cols: number): v is Row {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (
    typeof o.label === 'string' &&
    Array.isArray(o.cells) &&
    o.cells.length === cols &&
    o.cells.every((c) => typeof c === 'string') &&
    (o.warn === undefined || typeof o.warn === 'boolean')
  )
}

function parse(spec: FigureSpec): { head: string[]; rows: Row[] } | null {
  const head = spec.head
  if (!Array.isArray(head) || (head.length !== 2 && head.length !== 3)) return null
  if (!head.every((h): h is string => typeof h === 'string')) return null
  const cols = head.length - 1
  const rows = Array.isArray(spec.rows)
    ? spec.rows.filter((r): r is Row => isRow(r, cols)).slice(0, MAX_ROWS)
    : []
  if (rows.length < MIN_ROWS) return null
  return { head, rows }
}

/** 对比矩阵：HTML 表格，首列 sticky，窄屏横滚且右缘渐隐。 */
export default function Matrix({ spec }: { spec: FigureSpec }) {
  const data = parse(spec)
  const wrapRef = useRef<HTMLDivElement>(null)
  const [fade, setFade] = useState(false)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => setFade(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
    update()
    el.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      el.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [data !== null])

  if (!data) return null
  const { head, rows } = data

  return (
    <div className="fig-table-wrap" ref={wrapRef} data-fade={fade ? 'right' : undefined}>
      <table className="fig-matrix">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.warn ? 'is-warn' : undefined}>
              <th scope="row">{r.label}</th>
              {r.cells.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
