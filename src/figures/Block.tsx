import type { FigureSpec } from '../lib/figures'
import { useNarrow } from '../lib/figures'

type Module = { id: string; label: string; accent?: boolean; kind?: string; sub?: string }
type Pins = { vin: string; vout: string; en: string; gnd: string }
type Data = { frameLabel: string; pins: Pins; mod: (id: string) => Module; has: (id: string) => boolean }

function isModule(v: unknown): v is Module {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    typeof o.label === 'string' &&
    (o.accent === undefined || typeof o.accent === 'boolean') &&
    (o.kind === undefined || typeof o.kind === 'string') &&
    (o.sub === undefined || typeof o.sub === 'string')
  )
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function parse(spec: FigureSpec): Data {
  const list = Array.isArray(spec.modules) ? spec.modules.filter(isModule) : []
  const map = new Map(list.map((m) => [m.id, m]))
  const p = (spec.pins && typeof spec.pins === 'object' ? spec.pins : {}) as Record<string, unknown>
  return {
    frameLabel: str(spec.frameLabel),
    pins: { vin: str(p.vin), vout: str(p.vout), en: str(p.en), gnd: str(p.gnd) },
    mod: (id) => map.get(id) ?? { id, label: '' },
    has: (id) => map.has(id),
  }
}

/** 估算 mono 文字宽度：CJK 1em/字，其余 0.6em/字。 */
function textWidth(t: string, fs: number): number {
  let w = 0
  for (const ch of t) w += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? fs : fs * 0.6
  return w
}

const boxClass = (m: Module) => (m.kind === 'protect' ? 'bx-w' : m.accent ? 'bx-a' : 'bx')

/* 箭头规则同 Flow.tsx：线段离起点框 3px 起，离终点框 9px 止；7px 实心箭头尖端离终点框 2px。 */
const LINE_START = 3
const LINE_END = 9
const TIP = 2
const HEAD_HALF = 3.5

type Dir = 'r' | 'l' | 'u' | 'd'

/** 箭头头部：(x,y) 为目标框边缘坐标，dir 为箭头指向。 */
function Head({ x, y, dir, cls = 'ah' }: { x: number; y: number; dir: Dir; cls?: string }) {
  const s = dir === 'r' || dir === 'd' ? -1 : 1
  const pts =
    dir === 'r' || dir === 'l'
      ? `${x + s * LINE_END},${y - HEAD_HALF} ${x + s * TIP},${y} ${x + s * LINE_END},${y + HEAD_HALF}`
      : `${x - HEAD_HALF},${y + s * LINE_END} ${x},${y + s * TIP} ${x + HEAD_HALF},${y + s * LINE_END}`
  return <polygon className={cls} points={pts} />
}

/** 水平箭头：from/to 为起止框边缘 x；startGap=false 时从 from 直接起笔（如连接点）。 */
function ArrowH({ from, to, y, line = 'ln', head = 'ah', startGap = true }: {
  from: number; to: number; y: number; line?: string; head?: string; startGap?: boolean
}) {
  const s = to > from ? 1 : -1
  const x1 = startGap ? from + s * LINE_START : from
  const x2 = to - s * LINE_END
  return (
    <g>
      <line className={line} x1={x1} y1={y} x2={x2} y2={y} />
      <Head x={to} y={y} dir={s > 0 ? 'r' : 'l'} cls={head} />
    </g>
  )
}

function ArrowV({ from, to, x, line = 'ln' }: { from: number; to: number; x: number; line?: string }) {
  const s = to > from ? 1 : -1
  return (
    <g>
      <line className={line} x1={x} y1={from + s * LINE_START} x2={x} y2={to - s * LINE_END} />
      <Head x={x} y={to} dir={s > 0 ? 'd' : 'u'} />
    </g>
  )
}

function Box({ m, x, y, w, h, fs = 12.5 }: { m: Module; x: number; y: number; w: number; h: number; fs?: number }) {
  return (
    <g>
      <rect className={boxClass(m)} x={x} y={y} width={w} height={h} rx={8} />
      <text x={x + w / 2} y={y + h / 2} fontSize={fs} textAnchor="middle" dominantBaseline="central">
        {m.label}
      </text>
    </g>
  )
}

function Pin({ label, x, y, w, h }: { label: string; x: number; y: number; w: number; h: number }) {
  return (
    <g>
      <rect className="bx" x={x} y={y} width={w} height={h} rx={6} />
      <text className="mono" x={x + w / 2} y={y + h / 2} fontSize={11} textAnchor="middle"
        dominantBaseline="central">
        {label}
      </text>
    </g>
  )
}

function Cap({ m, x, y, w, h, fs = 12.5 }: { m: Module; x: number; y: number; w: number; h: number; fs?: number }) {
  const cx = x + w / 2
  return (
    <g>
      <rect className={boxClass(m)} x={x} y={y} width={w} height={h} rx={8} />
      <text x={cx} y={y + h / 2 - 7} fontSize={fs} textAnchor="middle" dominantBaseline="central">
        {m.label}
      </text>
      {m.sub && (
        <text className="mono" x={cx} y={y + h / 2 + 9} fontSize={9.5} textAnchor="middle"
          dominantBaseline="central" style={{ fill: 'var(--text-muted)' }}>
          {m.sub}
        </text>
      )}
    </g>
  )
}

function Desktop({ d }: { d: Data }) {
  const { pins, mod, has } = d
  const en = pins.en !== ''
  /* 外框底边：有保护行时固定 330；否则收到最下一行模块底部 + 16。 */
  const lastBottom = has('logic') ? 234 : has('bandgap') || has('ea') || has('fb') ? 166 : 98
  const frameB = has('protect') ? 330 : lastBottom + 16
  return (
    <svg viewBox="0 0 720 350" role="img" aria-hidden="true">
      <rect className="bx-p" x={96} y={24} width={436} height={frameB - 24} rx={10} />
      <text className="mono" x={96} y={14} fontSize={10} dominantBaseline="central"
        style={{ fill: 'var(--text-muted)' }}>
        {d.frameLabel}
      </text>

      <Pin label={pins.vin} x={8} y={58} w={76} h={38} />
      <Pin label={pins.vout} x={620} y={58} w={76} h={38} />
      {en && <Pin label={pins.en} x={8} y={194} w={76} h={38} />}
      {has('cout') && <Cap m={mod('cout')} x={620} y={150} w={76} h={44} />}

      {has('pmos') && <Box m={mod('pmos')} x={252} y={56} w={264} h={42} />}
      {has('bandgap') && <Box m={mod('bandgap')} x={112} y={124} w={124} h={42} />}
      {has('ea') && <Box m={mod('ea')} x={252} y={124} w={124} h={42} />}
      {has('fb') && <Box m={mod('fb')} x={392} y={124} w={124} h={42} />}
      {has('logic') && <Box m={mod('logic')} x={112} y={192} w={124} h={42} />}
      {has('protect') && <Box m={mod('protect')} x={252} y={262} w={264} h={40} fs={11} />}

      {/* 1 VIN → PMOS */}
      {has('pmos') && <ArrowH from={84} to={252} y={77} />}
      {/* 2 PMOS → VOUT（主功率路径） */}
      {has('pmos') && <ArrowH from={516} to={620} y={77} line="ln-a" head="ah-a" />}
      {/* 3 VOUT → 输出电容；无电容时仅保留 VOUT 到输出节点的引线 */}
      {has('cout') && <ArrowV from={96} to={150} x={658} />}
      {!has('cout') && has('fb') && <line className="ln" x1={658} y1={96 + LINE_START} x2={658} y2={145} />}
      {/* 4 输出节点 → 输出反馈 */}
      {has('fb') && <ArrowH from={658} to={516} y={145} startGap={false} />}
      {has('fb') && <circle className="ah" cx={658} cy={145} r={3} />}
      {/* 5 输出反馈 → 误差放大器 */}
      {has('fb') && has('ea') && <ArrowH from={392} to={376} y={145} />}
      {/* 6 Bandgap → 误差放大器 */}
      {has('bandgap') && has('ea') && <ArrowH from={236} to={252} y={145} />}
      {/* 7 误差放大器 → PMOS 栅极 */}
      {has('ea') && has('pmos') && <ArrowV from={124} to={98} x={314} line="ln-m" />}
      {/* 8 LOGIC → 误差放大器 */}
      {has('logic') && has('ea') && (
        <>
          <path className="ln-m" d={`M${236 + LINE_START},213 H244 V178 H314 V${166 + LINE_END}`} />
          <Head x={314} y={166} dir="u" />
        </>
      )}
      {/* 9 保护组 → PMOS（穿过 376–392 空隙） */}
      {has('protect') && has('pmos') && <ArrowV from={262} to={98} x={384} line="ln-m" />}
      {/* 10 EN → LOGIC */}
      {en && has('logic') && <ArrowH from={84} to={112} y={213} />}

      {/* 接地（经输出电容） */}
      {has('cout') && (
      <>
      <line className="ln" x1={658} y1={194} x2={658} y2={292} />
      <line className="ln" x1={652} y1={292} x2={664} y2={292} />
      <line className="ln" x1={654.5} y1={294} x2={661.5} y2={294} />
      <line className="ln" x1={656.5} y1={296} x2={659.5} y2={296} />
      <text className="mono" x={676} y={293} fontSize={10} dominantBaseline="central"
        style={{ fill: 'var(--text-muted)' }}>
        {pins.gnd}
      </text>
      </>
      )}
    </svg>
  )
}

/** 手机箭头头部：(x,y) 为尖端；len×half 由线长决定（<20px 用 5×3.5，否则 6×4）。 */
function MHead({ x, y, dir, short }: { x: number; y: number; dir: Dir; short: boolean }) {
  const len = short ? 5 : 6
  const half = short ? 3.5 : 4
  const s = dir === 'r' || dir === 'd' ? -1 : 1
  const pts =
    dir === 'r' || dir === 'l'
      ? `${x + s * len},${y - half} ${x},${y} ${x + s * len},${y + half}`
      : `${x - half},${y + s * len} ${x},${y} ${x + half},${y + s * len}`
  return <polygon className="ah" points={pts} />
}

/** 手机直线箭头：(x1,y1) 起笔，(x2,y2) 为尖端；仅水平或竖直。 */
function MArrow({ x1, y1, x2, y2, line = 'ln' }: {
  x1: number; y1: number; x2: number; y2: number; line?: string
}) {
  const horiz = y1 === y2
  const d = horiz ? x2 - x1 : y2 - y1
  const short = Math.abs(d) < 20
  const len = short ? 5 : 6
  const s = d > 0 ? 1 : -1
  const dir: Dir = horiz ? (s > 0 ? 'r' : 'l') : s > 0 ? 'd' : 'u'
  return (
    <g>
      <line className={line} x1={x1} y1={y1}
        x2={horiz ? x2 - s * len : x2} y2={horiz ? y2 : y2 - s * len} />
      <MHead x={x2} y={y2} dir={dir} short={short} />
    </g>
  )
}

function Mobile({ d }: { d: Data }) {
  const { pins, mod, has } = d
  const en = pins.en !== ''
  const group = has('fb') || has('ea') || has('bandgap')
  const warnText = `⚠ ${mod('protect').label}`
  const warnY = 456
  const warnEnd = Math.round(16 + textWidth(warnText, 10.5) + 6)
  const rail = { strokeWidth: 1.5 }
  return (
    <svg viewBox="0 0 360 500" role="img" aria-hidden="true">
      {/* 主功率路径：VIN → PMOS → VOUT */}
      <Pin label={pins.vin} x={110} y={6} w={140} h={36} />
      {has('pmos') && (
        <>
          <MArrow x1={180} y1={42} x2={180} y2={62} />
          <Box m={mod('pmos')} x={20} y={64} w={320} h={44} fs={13} />
          <MArrow x1={180} y1={108} x2={180} y2={128} />
        </>
      )}
      <Pin label={pins.vout} x={110} y={130} w={140} h={36} />

      {/* 输出电容 + 接地 */}
      {has('cout') && (
      <>
      <MArrow x1={230} y1={166} x2={230} y2={190} />
      <Cap m={mod('cout')} x={210} y={192} w={130} h={44} fs={12.5} />
      <line className="ln" x1={275} y1={236} x2={275} y2={254} />
      <line className="ln" x1={269} y1={254} x2={281} y2={254} />
      <line className="ln" x1={271} y1={256} x2={279} y2={256} />
      <line className="ln" x1={273} y1={258} x2={277} y2={258} />
      <text className="mono" x={292} y={258} fontSize={10} dominantBaseline="central"
        style={{ fill: 'var(--text-muted)' }}>
        {pins.gnd}
      </text>
      </>
      )}

      {/* 反馈与基准组 */}
      {group && (
        <>
          <rect className="bx-p" x={8} y={272} width={344} height={116} rx={10} />
          <text className="mono" x={16} y={286} fontSize={10} dominantBaseline="central"
            style={{ fill: 'var(--text-muted)' }}>
            反馈与基准
          </text>
        </>
      )}
      {has('fb') && <Box m={mod('fb')} x={16} y={300} w={100} h={40} fs={12} />}
      {has('ea') && <Box m={mod('ea')} x={130} y={300} w={100} h={40} fs={12} />}
      {has('bandgap') && <Box m={mod('bandgap')} x={244} y={300} w={100} h={40} fs={12} />}
      {has('fb') && has('ea') && <MArrow x1={116} y1={320} x2={128} y2={320} />}
      {has('bandgap') && has('ea') && <MArrow x1={244} y1={320} x2={232} y2={320} />}
      {/* 反馈取自输出：VOUT 左缘 → 输出反馈顶边 */}
      {has('fb') && (
        <>
          <path className="ln-m" d="M110,148 H76 V298" />
          <MHead x={76} y={298} dir="d" short={false} />
        </>
      )}

      {/* EN → LOGIC → 误差放大器 */}
      {en && <Pin label={pins.en} x={16} y={404} w={100} h={36} />}
      {has('logic') && <Box m={mod('logic')} x={130} y={404} w={100} h={40} fs={12} />}
      {en && has('logic') && <MArrow x1={116} y1={422} x2={128} y2={422} />}
      {has('logic') && has('ea') && <MArrow x1={180} y1={402} x2={180} y2={342} line="ln-m" />}

      {/* 保护 */}
      {has('protect') && (
        <text className="mono" x={16} y={warnY} fontSize={10.5} dominantBaseline="central"
          style={{ fill: 'var(--warn)' }}>
          {warnText}
        </text>
      )}

      {/* 左轨：误差放大器 → PMOS 栅极（从底部出线，绕开输出反馈框与组框边） */}
      {has('ea') && has('pmos') && (
        <>
          <path className="ln-m" style={rail} d="M150,340 V356 H4 V86 H13" />
          <MHead x={19} y={86} dir="r" short={false} />
        </>
      )}
      {/* 右轨：保护 → PMOS 右缘 */}
      {has('protect') && has('pmos') && (
        <>
          <path className="ln-m" style={rail} d={`M${warnEnd},${warnY} H356 V86 H347`} />
          <MHead x={341} y={86} dir="l" short={false} />
        </>
      )}
    </svg>
  )
}

/** 2.2 LDO 模块框图：桌面 720×350，手机单列 360 宽。 */
export default function Block({ spec }: { spec: FigureSpec }) {
  const narrow = useNarrow(720)
  const d = parse(spec)
  return narrow ? <Mobile d={d} /> : <Desktop d={d} />
}
