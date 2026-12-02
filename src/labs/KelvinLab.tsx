import { useState, type ReactNode } from 'react'
import './labs.css'

type Mode = '2w' | '4w'
type State = { mode: Mode; rLead: number; current: number }

const R_DUT = 10
const DEFAULT: State = { mode: '2w', rLead: 0.5, current: 0.1 }
const TABS = ['① 两条线错在哪', '② 四线怎么绕开', '③ 电流越大越明显'] as const

// geometry (viewBox 520 x 300)
const W = 520
const H = 300
const YF = 70 // force rail
const YD = 150 // DUT row
const YS = 230 // sense rail
const PL = 28 // left port inner edge
const PR = 492 // right port inner edge
const AX = 180 // DUT pad A
const BX = 340 // DUT pad B
const LZ = [90, 130] as const // left lead resistor span
const RZ = [390, 430] as const // right lead resistor span

/** zigzag from x1 to x2 at height y, as a path fragment starting with L */
function zig(x1: number, x2: number, y: number, peaks: number, amp: number) {
  const step = (x2 - x1) / (peaks * 2)
  let d = ''
  for (let i = 1; i < peaks * 2; i++) d += ` L${x1 + step * i},${y + (i % 2 ? -amp : amp)}`
  return d + ` L${x2},${y}`
}

// slider <-> current (log scale, 1 mA … 1000 mA)
const toSlider = (a: number) => Math.round((Math.log10(a * 1000) / 3) * 1000)
const fromSlider = (s: number) => Math.pow(10, (s / 1000) * 3) / 1000
const fmtMA = (a: number) => {
  const ma = a * 1000
  return ma < 10 ? ma.toFixed(1) : ma.toFixed(0)
}
const fmtV = (v: number) => (v !== 0 && Math.abs(v) < 0.001 ? v.toFixed(4) : v.toFixed(3))

type Ax = 'l' | 'c' | 'r'
type Ay = 't' | 'm' | 'b'
function Label({ x, y, ax = 'c', ay = 'm', tone, children }: {
  x: number; y: number; ax?: Ax; ay?: Ay; tone?: string; children: ReactNode
}) {
  const tx = ax === 'l' ? '0' : ax === 'c' ? '-50%' : '-100%'
  const ty = ay === 't' ? '0' : ay === 'm' ? '-50%' : '-100%'
  return (
    <span className={'kl-label' + (tone ? ' ' + tone : '')}
      style={{ left: (x / W) * 100 + '%', top: (y / H) * 100 + '%', transform: `translate(${tx},${ty})` }}>
      {children}
    </span>
  )
}

export default function KelvinLab() {
  const [s, setS] = useState<State>(DEFAULT)
  const [tab, setTab] = useState(0)
  const { mode, rLead, current } = s
  const is2w = mode === '2w'

  const vTrue = current * R_DUT
  const vLead = current * rLead
  const vDrop = is2w ? 2 * vLead : 0
  const reading = vTrue + vDrop
  const err = (vDrop / vTrue) * 100
  const bad = err > 1
  const t = Math.log10(current * 1000) / 3
  const dur = 0.9 - 0.55 * t

  // ---- paths ----
  const dut = `M${AX},${YD} L215,${YD}${zig(215, 305, YD, 4, 10)} L${BX},${YD}`
  const leadZigL = (y: number) => `M${LZ[0]},${y}${zig(LZ[0], LZ[1], y, 3, 6)}`
  const leadZigR = (y: number) => `M${RZ[0]},${y}${zig(RZ[0], RZ[1], y, 3, 6)}`

  // 4-wire
  const f4L = `M${PL},${YF} L${LZ[0]},${YF}${zig(LZ[0], LZ[1], YF, 3, 6)} L${AX},${YF} L${AX},${YD}`
  const f4R = `M${BX},${YD} L${BX},${YF} L${RZ[0]},${YF}${zig(RZ[0], RZ[1], YF, 3, 6)} L${PR},${YF}`
  const s4L = `M${PL},${YS} L${LZ[0]},${YS}${zig(LZ[0], LZ[1], YS, 3, 6)} L${AX},${YS} L${AX},${YD}`
  const s4R = `M${BX},${YD} L${BX},${YS} L${RZ[0]},${YS}${zig(RZ[0], RZ[1], YS, 3, 6)} L${PR},${YS}`
  const flow4 = f4L + ' ' + dut.replace(/^M[^L]*/, 'L' + AX + ',' + YD + ' ') + ' ' + f4R.replace(/^M[^L]*/, '')

  // 2-wire: ports tied by a jumper, one merged wire per side
  const JL = 40
  const JR = 480
  const w2L = `M${JL},${YD} L${LZ[0]},${YD} M${LZ[1]},${YD} L${AX},${YD}`
  const w2R = `M${BX},${YD} L${RZ[0]},${YD} M${RZ[1]},${YD} L${JR},${YD}`
  const jumpers = `M${PL},${YF} L${JL},${YF} L${JL},${YS} L${PL},${YS} M${PR},${YF} L${JR},${YF} L${JR},${YS} L${PR},${YS}`
  const flow2 = `M${PL},${YF} L${JL},${YF} L${JL},${YD} L${LZ[0]},${YD}${zig(LZ[0], LZ[1], YD, 3, 6)} L${AX},${YD}`
    + ` L215,${YD}${zig(215, 305, YD, 4, 10)} L${BX},${YD} L${RZ[0]},${YD}${zig(RZ[0], RZ[1], YD, 3, 6)} L${JR},${YD} L${JR},${YF} L${PR},${YF}`

  const wire = '#AEAEB2'
  const ink = '#1D1D1F'
  const halo = (d: string, color: string) => (
    <path d={d} fill="none" stroke={color} strokeOpacity={0.16} strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" />
  )

  const captions = [
    '两根线既要送电流又要量电压，引线上的压降也进了读数。',
    'Sense 只量电压、不走电流，引线压降被甩出测量回路。',
    'I 越大，2×I×R_lead 越大，2 线误差跟着涨。',
  ]
  const detail = is2w
    ? `现在是 2 线：表读 ${reading.toFixed(3)} V，比真值多出 ${fmtV(vDrop)} V（相对误差 ${err.toFixed(1)}%，只取决于 2×R_lead ÷ R_dut）。`
    : `现在是 4 线：表读 ${reading.toFixed(3)} V，与真值一致；Force 引线上照样有 ${fmtV(2 * vLead)} V 压降，但不在测量回路里。`

  const pctDut = (vTrue / reading) * 100
  const pctLead = 100 - pctDut

  return (
    <div className="kl">
      <div className="kl-head">
        <p className="kl-title">Kelvin 四线测量：为什么要多拉两根线</p>
        <p className="kl-sub">拖动引线电阻与负载电流，对比 2 线与 4 线的读数</p>
      </div>

      <div className="kl-tabs" role="tablist">
        {TABS.map((label, i) => (
          <button key={label} type="button" role="tab" aria-selected={tab === i}
            className={'kl-tab' + (tab === i ? ' is-on' : '')} onClick={() => setTab(i)}>{label}</button>
        ))}
      </div>

      <div className="kl-body">
        <div>
          <div className="kl-meter" aria-live="polite">
            <span className="kl-meter-tag">DMM · {is2w ? '2-Wire' : '4-Wire'}</span>
            <span className="kl-meter-val kl-num">{reading.toFixed(3)} V</span>
            <span className={'kl-meter-err kl-num' + (bad ? ' kl-bad' : '')}>误差 {err.toFixed(1)}%</span>
          </div>

          <div className="kl-stage">
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={is2w ? '两线测量电路' : '四线测量电路'}>
              {/* highlights by tab */}
              {tab === 0 && <>
                {is2w
                  ? <>{halo(leadZigL(YD), 'var(--danger)')}{halo(leadZigR(YD), 'var(--danger)')}</>
                  : <>{halo(leadZigL(YF), 'var(--danger)')}{halo(leadZigR(YF), 'var(--danger)')}</>}
              </>}
              {tab === 1 && !is2w && <>{halo(s4L, 'var(--primary)')}{halo(s4R, 'var(--primary)')}</>}
              {tab === 2 && halo(is2w ? flow2 : flow4, 'var(--primary)')}

              {is2w ? (
                <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                  <path d={jumpers} stroke={wire} strokeWidth={4} />
                  <path d={w2L} stroke={wire} strokeWidth={4} />
                  <path d={w2R} stroke={wire} strokeWidth={4} />
                  <path d={leadZigL(YD)} stroke="var(--danger)" strokeWidth={2.5} strokeDasharray="4 3" />
                  <path d={leadZigR(YD)} stroke="var(--danger)" strokeWidth={2.5} strokeDasharray="4 3" />
                </g>
              ) : (
                <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                  <path d={f4L} stroke={wire} strokeWidth={4} />
                  <path d={f4R} stroke={wire} strokeWidth={4} />
                  <path d={s4L} stroke={ink} strokeWidth={1.5} />
                  <path d={s4R} stroke={ink} strokeWidth={1.5} />
                </g>
              )}

              {/* DUT */}
              <path d={dut} fill="none" stroke={ink} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />

              {/* current flow */}
              <path key={mode} d={is2w ? flow2 : flow4} className="kl-flow" fill="none" stroke="var(--primary)"
                strokeWidth={tab === 2 ? 2.5 : 2} strokeLinecap="round" strokeLinejoin="round"
                style={{ animationDuration: dur.toFixed(2) + 's' }} />

              {/* pads and ports */}
              <circle cx={AX} cy={YD} r={4.5} fill="#fff" stroke={ink} strokeWidth={2} />
              <circle cx={BX} cy={YD} r={4.5} fill="#fff" stroke={ink} strokeWidth={2} />
              {[[16, YF], [16, YS], [PR, YF], [PR, YS]].map(([x, y]) => (
                <rect key={x + '-' + y} x={x} y={y - 6} width={12} height={12} rx={3} fill="#fff" stroke={ink} strokeWidth={1.5} />
              ))}
            </svg>

            <div className="kl-labels" aria-hidden="true">
              <Label x={14} y={YF - 10} ax="l" ay="b" tone="is-port">FORCE+</Label>
              <Label x={14} y={YS + 10} ax="l" ay="t" tone="is-port">SENSE+</Label>
              <Label x={506} y={YF - 10} ax="r" ay="b" tone="is-port">FORCE−</Label>
              <Label x={506} y={YS + 10} ax="r" ay="t" tone="is-port">SENSE−</Label>

              <Label x={260} y={YD - 16} ay="b" tone="is-mono">R_dut 10 Ω</Label>
              <Label x={260} y={YD + 16} ay="t" tone="is-mono is-primary">I {fmtMA(current)} mA</Label>

              {is2w ? <>
                <Label x={110} y={YD - 12} ay="b" tone="is-mono is-danger">R_lead</Label>
                <Label x={410} y={YD - 12} ay="b" tone="is-mono is-danger">R_lead</Label>
                <Label x={110} y={YD + 12} ay="t" tone="is-mono is-danger">+{fmtV(vLead)} V</Label>
                <Label x={410} y={YD + 12} ay="t" tone="is-mono is-danger">+{fmtV(vLead)} V</Label>
              </> : <>
                <Label x={110} y={YF + 12} ay="t" tone="is-mono">R_lead</Label>
                <Label x={410} y={YF + 12} ay="t" tone="is-mono">R_lead</Label>
                <Label x={110} y={YS - 12} ay="b" tone="is-mono is-muted">R_lead</Label>
                <Label x={410} y={YS - 12} ay="b" tone="is-mono is-muted">R_lead</Label>
              </>}
            </div>
          </div>
        </div>

        <div className="kl-ctrl">
          <div className="kl-seg" role="radiogroup" aria-label="接法">
            {(['2w', '4w'] as const).map(m => (
              <button key={m} type="button" role="radio" aria-checked={mode === m}
                className={mode === m ? 'is-on' : undefined}
                onClick={() => setS(p => ({ ...p, mode: m }))}>{m === '2w' ? '2-Wire' : '4-Wire'}</button>
            ))}
          </div>

          <label className="kl-field">
            <span className="kl-field-row">引线电阻 R_lead <b className="kl-num">{rLead.toFixed(2)} Ω</b></span>
            <input type="range" min={0.1} max={5} step={0.05} value={rLead}
              onChange={e => setS(p => ({ ...p, rLead: Number(e.target.value) }))} />
            <span className="kl-field-scale kl-num"><span>0.1 Ω</span><span>5 Ω</span></span>
          </label>

          <label className="kl-field">
            <span className="kl-field-row">负载电流 I <b className="kl-num">{fmtMA(current)} mA</b></span>
            <input type="range" min={0} max={1000} step={1} value={toSlider(current)}
              onChange={e => setS(p => ({ ...p, current: fromSlider(Number(e.target.value)) }))} />
            <span className="kl-field-scale kl-num"><span>1 mA</span><span>1000 mA</span></span>
          </label>

          <button type="button" className="kl-reset" onClick={() => { setS(DEFAULT); setTab(0) }}>重置</button>
        </div>
      </div>

      <div className="kl-cells">
        <div className="kl-cell">
          <div className="kl-cell-k">真值</div>
          <div className="kl-cell-v kl-num">{vTrue.toFixed(3)} V</div>
        </div>
        <div className="kl-cell">
          <div className="kl-cell-k">表读数</div>
          <div className={'kl-cell-v kl-num' + (bad ? ' kl-bad' : '')}>{reading.toFixed(3)} V</div>
        </div>
        <div className="kl-cell">
          <div className="kl-cell-k">误差</div>
          <div className={'kl-cell-v kl-num ' + (bad ? 'kl-bad' : 'kl-good')}>{err.toFixed(1)}%</div>
        </div>
      </div>
      <p className="kl-note">
        引线压降 2×I×R_lead = <span className="kl-num">{fmtV(2 * vLead)} V</span>
        {is2w ? '，全部算进了读数' : '，4 线下不进读数'}
      </p>

      <div className="kl-bar-wrap">
        <div className="kl-bar-k">表读数里有什么</div>
        <div className="kl-bar" role="img" aria-label={`V_dut ${pctDut.toFixed(1)}%，V_lead×2 ${pctLead.toFixed(1)}%`}>
          <i style={{ width: pctDut + '%', background: 'var(--primary)' }} />
          <i style={{ width: pctLead + '%', background: 'var(--danger)' }} />
        </div>
        <div className="kl-bar-legend">
          <span><i className="kl-swatch" style={{ background: 'var(--primary)' }} />V_dut <b className="kl-num">{pctDut.toFixed(1)}%</b></span>
          <span><i className="kl-swatch" style={{ background: 'var(--danger)' }} />V_lead×2 <b className="kl-num">{pctLead.toFixed(1)}%</b></span>
        </div>
      </div>

      <div className="kl-caption">
        <p>{captions[tab]}</p>
        <p>{detail}</p>
      </div>
    </div>
  )
}
