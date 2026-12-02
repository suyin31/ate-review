import {useEffect, useRef, useState} from 'react'

/* 开漏上拉 vs 推挽输出：电路 SVG（viewBox 480×340，只画线不画字）+ HTML 标签层 + SVG 示波器。
   一个 rAF 循环驱动粒子、VOUT 读数和波形重绘；React state 只在控件变化时更新。 */
const VDD = 3.3, VIH = 0.7 * VDD, VOL = 0.4, RON = 0.04, SAMPLE = 8, SPAN = 40, HALF = 20
const W = 480, H = 340
const SW = 360, SH = 180, Y_TOP = 6, Y_BOT = 126, VIN_HI = 146, VIN_LO = 172
const AMBER = '#FF9F0A'
const MODES = ['推挽', '开漏'], INPUTS = ['0', '1', '方波']

const px = (x: number) => `${(x / W) * 100}%`, py = (y: number) => `${(y / H) * 100}%`
const vy = (v: number) => Y_BOT - (v / VDD) * (Y_BOT - Y_TOP)
const tx = (t: number) => (t / SPAN) * SW
const fmtT = (us: number) => us < 1 ? `${(us * 1000).toFixed(us < 0.01 ? 1 : 0)} ns` : `${us.toFixed(us < 10 ? 1 : 0)} µs`

/** 方波一个周期内 VOUT 的 RC 解析式：0–20 µs 经上拉充电，20–40 µs 经 NMOS 放电 */
function vout(t: number, tau: number, tauDown: number, input: number) {
  if (input === 0) return 0
  if (input === 1) return VDD
  if (t < HALF) return VDD * (1 - Math.exp(-t / tau))
  const top = VDD * (1 - Math.exp(-HALF / tau))
  return top * Math.exp(-(t - HALF) / tauDown)
}
/** 电流（mA）映射到 1–4 档粒子速度；0 表示不画 */
const level = (mA: number) => mA >= 1 ? 4 : mA >= 0.3 ? 3 : mA >= 0.1 ? 2 : mA > 0.004 ? 1 : 0

function Label({x, y, name, value, align = 'left', valueRef}: {x: number; y: number; name: string; value: string; align?: 'left' | 'right'; valueRef?: React.Ref<HTMLElement>}) {
  const pos = align === 'left' ? {left: px(x)} : {right: px(W - x)}
  return <span className="od-label" data-lab-label={name} style={{...pos, top: py(y), textAlign: align}}>
    <span>{name}</span><b ref={valueRef}>{value}</b>
  </span>
}

const Gnd = ({x, y}: {x: number; y: number}) => <g className="od-stroke">
  <path d={`M${x - 14} ${y}H${x + 14}M${x - 9} ${y + 6}H${x + 9}M${x - 4} ${y + 12}H${x + 4}`}/>
</g>

export default function OpenDrainLab() {
  const [mode, setMode] = useState(1), [input, setInput] = useState(2), [rp, setRp] = useState(10), [cb, setCb] = useState(200)
  const open = mode === 1
  const r = open ? rp : RON
  const tau = r * cb / 1000, tauDown = RON * cb / 1000 // kΩ × pF = ns → µs
  const voh = VDD * (1 - Math.exp(-SAMPLE / tau))
  const pass = voh >= VIH

  const params = useRef({tau, tauDown, input, r})
  params.current = {tau, tauDown, input, r}
  const chargePath = useRef<SVGPathElement>(null), dischargePath = useRef<SVGPathElement>(null)
  const dots = useRef<(SVGCircleElement | null)[]>([])
  const curve = useRef<SVGPathElement>(null), vinPath = useRef<SVGPathElement>(null), live = useRef<HTMLElement>(null), probe = useRef<SVGCircleElement>(null)

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let shownTau = params.current.tau, shownDown = params.current.tauDown, phase = 0, last = performance.now(), raf = 0
    const start = performance.now()
    const frame = (now: number) => {
      const {tau, tauDown, input, r} = params.current
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      // τ 在对数空间里平滑逼近，滑块拖动时整条波形连续变化
      const k = reduced ? 1 : 0.18
      shownTau = Math.exp(Math.log(shownTau) + (Math.log(tau) - Math.log(shownTau)) * k)
      shownDown = Math.exp(Math.log(shownDown) + (Math.log(tauDown) - Math.log(shownDown)) * k)
      let d = ''
      for (let i = 0; i < 240; i++) {
        const t = (i / 239) * SPAN
        d += `${i ? 'L' : 'M'}${tx(t).toFixed(2)} ${vy(vout(t, shownTau, shownDown, input)).toFixed(2)}`
      }
      curve.current?.setAttribute('d', d)
      const hi = input === 2 ? `M0 ${VIN_LO}V${VIN_HI}H${tx(HALF)}V${VIN_LO}H${SW}` : `M0 ${input ? VIN_HI : VIN_LO}H${SW}`
      vinPath.current?.setAttribute('d', hi)

      // 电路时钟：1 s 走 20 µs；只有方波才有边沿
      const simT = reduced ? SAMPLE : ((now - start) / 1000 * 20) % SPAN
      const v = vout(input === 2 ? simT : SPAN, shownTau, shownDown, input)
      if (live.current) live.current.textContent = `${v.toFixed(2)} V`
      probe.current?.setAttribute('cx', tx(input === 2 ? simT : SPAN).toFixed(2))
      probe.current?.setAttribute('cy', vy(v).toFixed(2))

      let dir: 0 | 1 | -1 = 0, lv = 0
      if (input === 2 && !reduced) {
        const rising = simT < HALF, since = rising ? simT : simT - HALF
        const mA = rising ? (VDD - v) / r : v / RON
        lv = since < 3 ? Math.max(level(mA), r === RON || !rising ? 4 : 1) : level(mA)
        if (lv) dir = rising ? 1 : -1
      }
      const path = dir === 1 ? chargePath.current : dir === -1 ? dischargePath.current : null
      phase = (phase + dt * lv * 0.35) % 1
      dots.current.forEach((c, i) => {
        if (!c) return
        if (!path) { c.setAttribute('visibility', 'hidden'); return }
        const len = path.getTotalLength(), p = path.getPointAtLength(((phase + i / 6) % 1) * len)
        c.setAttribute('visibility', 'visible'); c.setAttribute('cx', p.x.toFixed(1)); c.setAttribute('cy', p.y.toFixed(1))
        c.setAttribute('fill', dir === 1 ? 'var(--primary)' : AMBER)
      })
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const tip = open
    ? `Rp ${rp} kΩ：τ = ${fmtT(tau)}，8 µs 采样${pass ? '已到' : '只到'} ${voh.toFixed(1)} V，判 ${pass ? 'PASS' : 'FAIL'}。`
    : `推挽上管约 40 Ω：τ = ${fmtT(tau)}，8 µs 采样已到 ${voh.toFixed(1)} V，判 PASS。`

  return <section className="od-card" aria-label="开漏上拉 vs 推挽输出 交互电路">
    <header className="od-head">
      <h3>开漏上拉 vs 推挽输出</h3>
      <p>拖动 Rp、Cb，看 VOUT 的上升沿能否在 8 µs 采样点前越过 VIH。</p>
    </header>
    <div className="od-grid">
      <div className="od-stage">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${MODES[mode]}输出：VDD 3.3 V 经${open ? `上拉电阻 Rp ${rp} kΩ` : 'PMOS 上管'}到 VOUT，NMOS 下管接地，负载电容 Cb ${cb} pF，VOUT 进 ATE 比较器，门限 VIH 2.31 V，判定 ${pass ? 'PASS' : 'FAIL'}`}>
          <g className="od-stroke">
            {/* VDD 母线 */}
            <path d={`M40 40H300`}/>
            {/* 上管支路 */}
            <path d="M160 40V70M160 130V170"/>
            {open
              ? <rect x="150" y="70" width="20" height="60" rx="4" className="od-body"/>
              : <path d="M160 70V85H154M154 115H160V130M154 80V120M146 82V118"/>}
            {!open && <circle cx="141" cy="100" r="4" className="od-body"/>}
            {/* VOUT 节点 → 比较器 */}
            <path d="M160 170H360"/>
            {/* Cb 支路 */}
            <path d="M270 170V226M270 234V290M254 226H286M254 234H286"/>
            {/* NMOS 下管 */}
            <path d="M160 170V210H154M154 240H160V290M154 205V245M146 207V243"/>
            {/* 栅极驱动：VIN → NMOS，推挽时同时驱动 PMOS（90° 圆角） */}
            <path d={open ? 'M40 225H146' : 'M40 225H60V104Q60 100 64 100H137M60 225H146'}/>
            {/* 比较器 + 判定灯 */}
            <path d="M360 155L390 170L360 185Z" className="od-body"/>
            <path d="M375 150V162M390 170H420"/>
          </g>
          <circle cx="160" cy="170" r="3.5" className="od-dot"/>
          <circle cx="270" cy="170" r="3.5" className="od-dot"/>
          {!open && <circle cx="60" cy="225" r="3" className="od-dot"/>}
          <circle cx="40" cy="225" r="3.5" className="od-body od-stroke"/>
          <circle cx="432" cy="170" r="11" style={{fill: pass ? 'var(--ok)' : 'var(--danger)'}}/>
          <Gnd x={160} y={290}/><Gnd x={270} y={290}/>
          {/* 粒子路径（不可见），充电 VDD→上管→Cb，放电 Cb→NMOS→地 */}
          <path ref={chargePath} d="M160 40V170H270V226" fill="none" stroke="none"/>
          <path ref={dischargePath} d="M270 226V170H160V290" fill="none" stroke="none"/>
          {Array.from({length: 6}, (_, i) => <circle key={i} ref={el => { dots.current[i] = el }} r="2.5" visibility="hidden" className="od-particle"/>)}
        </svg>
        <div className="od-labels" aria-hidden="true">
          <Label x={40} y={6} name="VDD" value="3.3 V"/>
          <Label x={182} y={76} name={open ? 'Rp' : 'PMOS'} value={open ? `${rp} kΩ` : '上管'}/>
          <Label x={146} y={128} name="VOUT" value="0.00 V" align="right" valueRef={live}/>
          <Label x={182} y={206} name="NMOS" value="下管"/>
          <Label x={296} y={206} name="Cb" value={`${cb} pF`}/>
          <Label x={40} y={240} name="VIN" value={INPUTS[input]}/>
          <Label x={340} y={100} name="ATE 比较器" value="VIH 2.31 V"/>
          <Label x={412} y={194} name="判定" value={pass ? 'PASS' : 'FAIL'}/>
        </div>
      </div>

      <div className="od-side">
        <div className="od-readouts">
          <div><span>VOH（8 µs 采样）</span><b>{voh.toFixed(2)} V</b></div>
          <div><span>τ = Rp·Cb</span><b>{fmtT(tau)}</b></div>
          <div><span>tr(10–90%) = 2.2τ</span><b>{fmtT(2.2 * tau)}</b></div>
        </div>
        <div className={`od-verdict ${pass ? 'is-pass' : 'is-fail'}`} role="status">
          {pass ? 'PASS' : 'FAIL'}<span>VIH = 0.7 × VDD = 2.31 V</span>
        </div>

        <figure className="od-scope" aria-label={`示波器：VOUT 在 8 µs 采样点为 ${voh.toFixed(2)} V`}>
          <div className="od-scope-top"><span style={{left: `${(tx(SAMPLE) / SW) * 100}%`}}>采样 8 µs</span></div>
          <div className="od-scope-row">
            <svg viewBox={`0 0 ${SW} ${SH}`} preserveAspectRatio="none" role="img" aria-label="VOUT 与 VIN 波形">
              <g className="od-grid-lines">
                {Array.from({length: 7}, (_, i) => <path key={'v' + i} d={`M${(i + 1) * SW / 8} 0V${SH}`}/>)}
                {Array.from({length: 3}, (_, i) => <path key={'h' + i} d={`M0 ${(i + 1) * SH / 4}H${SW}`}/>)}
              </g>
              <path d={`M0 ${vy(VIH)}H${SW}`} className="od-level od-vih"/>
              <path d={`M0 ${vy(VOL)}H${SW}`} className="od-level"/>
              <path d={`M${tx(SAMPLE)} 0V${SH}`} className="od-level"/>
              <path d={`M${tx(SAMPLE) - 4} 0H${tx(SAMPLE) + 4}L${tx(SAMPLE)} 6Z`} className="od-tri"/>
              <path ref={vinPath} className="od-vin"/>
              <path ref={curve} className="od-vout"/>
              <circle ref={probe} r="3" className="od-probe"/>
            </svg>
            <div className="od-scope-labels">
              <span data-lab-label="VIH" style={{top: `${(vy(VIH) / SH) * 100}%`}}>VIH 2.31 V</span>
              <span data-lab-label="VOL" style={{top: `${(vy(VOL) / SH) * 100}%`}}>VOL 0.4 V</span>
            </div>
          </div>
          <div className="od-axis"><span>0</span><span>20</span><span>40 µs</span></div>
        </figure>

        <div className="od-controls">
          <div className="od-seg" role="group" aria-label="输出级类型">
            {MODES.map((m, i) => <button key={m} type="button" aria-pressed={mode === i} aria-label={`${m}输出`} onClick={() => setMode(i)}>{m}</button>)}
          </div>
          <div className="od-seg" role="group" aria-label="输入 VIN">
            {INPUTS.map((m, i) => <button key={m} type="button" aria-pressed={input === i} aria-label={`输入 ${m}`} onClick={() => setInput(i)}>{m}</button>)}
          </div>
          <label className="lab-range">
            <span>Rp <b>{open ? `${rp} kΩ` : '—'}</b></span>
            <input type="range" min={1} max={47} step={1} value={rp} disabled={!open} aria-label="上拉电阻 Rp，单位 kΩ" onChange={e => setRp(e.currentTarget.valueAsNumber)}/>
            {!open && <small className="od-hint">推挽由上管直接拉高</small>}
          </label>
          <label className="lab-range">
            <span>Cb <b>{cb} pF</b></span>
            <input type="range" min={10} max={500} step={10} value={cb} aria-label="负载电容 Cb，单位 pF" onChange={e => setCb(e.currentTarget.valueAsNumber)}/>
          </label>
        </div>
      </div>
    </div>
    <footer className="od-foot">
      <p>开漏：Rp 越大，RC 充电越慢；采样点太早就会读到低电平，把好芯片判成坏片。</p>
      <p>推挽：上管直接把节点拉高，边沿是 ns 级；但两个推挽输出不能直接并在一起，一高一低会短路。</p>
      <p className="od-tip" aria-live="polite">{tip}</p>
    </footer>
  </section>
}
