import type { ReactNode } from 'react'
import type { FigureSpec } from '../lib/figures'
import { useNarrow } from '../lib/figures'

type Kind = 'cond' | 'action' | 'warn'
type RawNode = { id: string; parent: string; label: string; kind?: Kind }
type TNode = { id: string; label: string; kind: Kind; depth: number; children: TNode[] }

const KINDS: readonly string[] = ['cond', 'action', 'warn']
const MAX_DEPTH = 3

function isKind(v: unknown): v is Kind {
  return typeof v === 'string' && KINDS.includes(v)
}

function isRoot(v: unknown): v is { id: string; label: string; kind?: Kind } {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return typeof o.id === 'string' && typeof o.label === 'string' && (o.kind === undefined || isKind(o.kind))
}

function isRawNode(v: unknown): v is RawNode {
  if (!isRoot(v)) return false
  return typeof (v as Record<string, unknown>).parent === 'string'
}

/** 从 root 出发建树：只收挂得上的节点，最多 4 层（root 为第 0 层），天然避开环。 */
function parse(spec: FigureSpec): TNode | null {
  if (!isRoot(spec.root)) return null
  const raw = Array.isArray(spec.nodes) ? spec.nodes.filter(isRawNode) : []
  const byParent = new Map<string, RawNode[]>()
  for (const n of raw) {
    const list = byParent.get(n.parent) ?? []
    list.push(n)
    byParent.set(n.parent, list)
  }
  const seen = new Set<string>([spec.root.id])
  const build = (id: string, label: string, kind: Kind, depth: number): TNode => {
    const children: TNode[] = []
    if (depth < MAX_DEPTH) {
      for (const c of byParent.get(id) ?? []) {
        if (seen.has(c.id)) continue
        seen.add(c.id)
        children.push(build(c.id, c.label, c.kind ?? 'action', depth + 1))
      }
    }
    return { id, label, kind, depth, children }
  }
  const root = build(spec.root.id, spec.root.label, spec.root.kind ?? 'action', 0)
  return root.children.length > 0 ? root : null
}

const boxClass = (k: Kind) => (k === 'cond' ? 'bx-p' : k === 'warn' ? 'bx-w' : 'bx')

const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/

/** 文字宽度估算：CJK 12.5px/字，其余 7px/字（按 12.5px 字号）。 */
function textW(s: string, scale = 1): number {
  let w = 0
  for (const ch of s) w += CJK.test(ch) ? 12.5 : 7
  return w * scale
}

const boxW = (s: string) => Math.min(200, Math.max(96, Math.round(textW(s) + 28)))

/* 箭头规则（同 Flow）：线段离起点框 3px 起，离终点框 9px 止；7px 实心箭头尖端离终点框 2px。 */
const LINE_START = 3
const LINE_END = 9
const TIP = 2
const HEAD_HALF = 3.5

function Elbow({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  // y1 = 父框底边，y2 = 子框顶边
  const ys = y1 + LINE_START
  const yb = y1 + 12
  const ye = y2 - LINE_END
  const tip = y2 - TIP
  return (
    <g>
      <path className="ln" d={`M ${x1} ${ys} V ${yb} H ${x2} V ${ye}`} fill="none" />
      <polygon className="ah" points={`${x2 - HEAD_HALF},${ye} ${x2},${tip} ${x2 + HEAD_HALF},${ye}`} />
    </g>
  )
}

type Placed = { node: TNode; cx: number; w: number; y: number }

function Desktop({ root }: { root: TNode }) {
  const W = 720
  const pad = 16
  const sib = 12
  const levelH = 66
  const h = 34
  const row2 = 44
  const top = 8

  // 子树宽度：自身框宽与子树并排宽度取大，保证同级间距 ≥ 12
  const subW = new Map<string, number>()
  const measure = (n: TNode): number => {
    const own = boxW(n.label)
    const kids = n.children.reduce((s, c) => s + measure(c), 0) + sib * Math.max(0, n.children.length - 1)
    const v = Math.max(own, kids)
    subW.set(n.id, v)
    return v
  }
  const total = measure(root)

  const placed: Placed[] = []
  const place = (n: TNode, left: number) => {
    const sw = subW.get(n.id) ?? 0
    placed.push({ node: n, cx: left + sw / 2, w: boxW(n.label), y: 0 })
    const kids = n.children.reduce((s, c) => s + (subW.get(c.id) ?? 0), 0) + sib * Math.max(0, n.children.length - 1)
    let x = left + (sw - kids) / 2
    for (const c of n.children) {
      place(c, x)
      x += (subW.get(c.id) ?? 0) + sib
    }
  }
  place(root, 0)

  // 整体放进 720：未溢出则居中；溢出则按比例压缩中心坐标（框宽不变、字号不变）
  const avail = W - pad * 2
  const k = total > avail ? avail / total : 1
  const off = total > avail ? pad : (W - total) / 2
  for (const p of placed) {
    p.cx = off + p.cx * k
    p.cx = Math.min(Math.max(p.cx, pad + p.w / 2), W - pad - p.w / 2)
  }

  // 每层检查重叠：重叠则奇数位节点下移一行（y += 44），后续层整体下移
  let y = top
  for (let d = 0; d <= MAX_DEPTH; d++) {
    const level = placed.filter((p) => p.node.depth === d).sort((a, b) => a.cx - b.cx)
    if (level.length === 0) break
    let overlap = false
    for (let i = 1; i < level.length; i++) {
      const a = level[i - 1]
      const b = level[i]
      if (a.cx + a.w / 2 + sib > b.cx - b.w / 2) overlap = true
    }
    level.forEach((p, i) => {
      p.y = overlap && i % 2 === 1 ? y + row2 : y
    })
    y += levelH + (overlap ? row2 : 0)
  }
  const H = Math.max(...placed.map((p) => p.y + h)) + top

  const at = new Map(placed.map((p) => [p.node.id, p]))
  const edges: ReactNode[] = []
  for (const p of placed) {
    for (const c of p.node.children) {
      const q = at.get(c.id)
      if (q) edges.push(<Elbow key={`${p.node.id}-${c.id}`} x1={p.cx} y1={p.y + h} x2={q.cx} y2={q.y} />)
    }
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
      {edges}
      {placed.map((p) => (
        <g key={p.node.id}>
          <rect className={boxClass(p.node.kind)} x={p.cx - p.w / 2} y={p.y} width={p.w} height={h} rx={8} />
          <text x={p.cx} y={p.y + h / 2} fontSize={12.5} textAnchor="middle" dominantBaseline="central">
            {p.node.label}
          </text>
        </g>
      ))}
    </svg>
  )
}

/** 按估算宽度把文字切成至多两行（13px 字号）。 */
function wrap(s: string, maxW: number): string[] {
  const scale = 13 / 12.5
  if (textW(s, scale) <= maxW) return [s]
  let line = ''
  for (const ch of s) {
    if (textW(line + ch, scale) > maxW) break
    line += ch
  }
  return [line, s.slice(line.length)]
}

function Mobile({ root }: { root: TNode }) {
  const W = 360
  const indent = 22
  const gap = 8
  const top = 8
  const padX = 14

  const flat: TNode[] = []
  const walk = (n: TNode) => {
    flat.push(n)
    n.children.forEach(walk)
  }
  walk(root)

  const pos = new Map<string, { x: number; y: number; h: number }>()
  const items: ReactNode[] = []
  const links: ReactNode[] = []
  const parentOf = new Map<string, TNode>()
  for (const n of flat) for (const c of n.children) parentOf.set(c.id, n)

  let cur = top
  for (const n of flat) {
    const x = 20 + n.depth * indent
    const w = 340 - n.depth * indent
    const lines = wrap(n.label, w - padX * 2)
    const h = lines.length > 1 ? 52 : 40
    const y = cur
    pos.set(n.id, { x, y, h })
    const par = parentOf.get(n.id)
    const pp = par ? pos.get(par.id) : undefined
    if (pp) {
      const lx = x - 10
      const my = y + h / 2
      links.push(<path key={`${n.id}-l`} className="ln-m" d={`M ${lx} ${pp.y + pp.h} V ${my} H ${x}`} />)
    }
    items.push(
      <g key={n.id}>
        <rect className={boxClass(n.kind)} x={x} y={y} width={w} height={h} rx={8} />
        {lines.map((t, i) => (
          <text key={i} x={x + padX} y={y + h / 2 + (lines.length > 1 ? (i - 0.5) * 17 : 0)} fontSize={13}
            dominantBaseline="central">
            {t}
          </text>
        ))}
      </g>,
    )
    cur = y + h + gap
  }
  const H = cur - gap + top
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
      {links}
      {items}
    </svg>
  )
}

/** 2.5 决策树：桌面按层布点 720，手机缩进列表 360。 */
export default function Tree({ spec }: { spec: FigureSpec }) {
  const narrow = useNarrow(720)
  const root = parse(spec)
  if (!root) return null
  return narrow ? <Mobile root={root} /> : <Desktop root={root} />
}
