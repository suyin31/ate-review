import { useState } from 'react'
import './labs.css'
import './agy/labs.css'

/** 板卡规格取自 T86X 板卡规范：DVI1 / DVI2 双通道 V/I 源，PVI3 单通道限时大电流脉冲。 */
type Board = { id: string; v: number; iMa: number; ch: number; note: string; pulse?: boolean }
const BOARDS: Board[] = [
  { id: 'DVI1', v: 50, iMa: 300, ch: 2, note: '双通道中等电流 V/I 源' },
  { id: 'DVI2', v: 50, iMa: 2000, ch: 2, note: '双通道 V/I 源' },
  { id: 'PVI3', v: 50, iMa: 100000, ch: 1, note: '全浮地限时大电流脉冲', pulse: true },
]

const fmtI = (ma: number) => (ma >= 1000 ? `${ma / 1000} A` : `${ma} mA`)

export default function TesterLab() {
  const [v, setV] = useState(5)
  const [i, setI] = useState(100)

  // 需求落在哪块板上：按 v3 的原判定顺序取第一块接得住的板卡
  const fit = BOARDS.find(b => v <= b.v && i <= b.iMa)
  const use = (b: Board) => Math.max(v / b.v, i / b.iMa)

  return (
    <div className="tl">
      <header className="tl-head">
        <p className="tl-title">一台测试机 = 一柜可编程仪器</p>
        <p className="tl-sub">拖动需要的电压和电流，看哪一块 VI 板卡接得住。</p>
      </header>

      <div className="tl-body">
        <div className="tl-boards">
          {BOARDS.map(b => {
            const ratio = use(b)
            const over = ratio > 1
            const on = fit?.id === b.id
            return (
              <div key={b.id} className={'tl-board' + (on ? ' is-on' : '') + (over ? ' is-over' : '')}>
                <div className="tl-board-top">
                  <span className="tl-board-id">{b.id}</span>
                  <span className="tl-board-ch num">{b.ch} CH</span>
                </div>
                <p className="tl-board-note">{b.note}</p>
                <dl className="tl-board-spec">
                  <div><dt>电压</dt><dd className="num">±{b.v} V</dd></div>
                  <div><dt>电流</dt><dd className="num">{b.pulse ? '100 A' : fmtI(b.iMa)}</dd></div>
                </dl>
                <div className="tl-board-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, ratio * 100)}%` }} /></div>
                <p className={'tl-board-state' + (over ? ' is-over' : on ? ' is-on' : '')}>
                  {over ? '超限' : on ? '接得住' : '够用'}
                </p>
              </div>
            )
          })}
        </div>

        <div className="tl-ctrl">
          <label className="tl-field">
            <span className="tl-field-row">需要的电压 <b className="num">{v} V</b></span>
            <input type="range" min={1} max={80} step={1} value={v} onChange={e => setV(Number(e.target.value))} />
            <span className="tl-scale num"><span>1 V</span><span>80 V</span></span>
          </label>
          <label className="tl-field">
            <span className="tl-field-row">需要的电流 <b className="num">{fmtI(i)}</b></span>
            <input type="range" min={10} max={5000} step={10} value={i} onChange={e => setI(Number(e.target.value))} />
            <span className="tl-scale num"><span>10 mA</span><span>5 A</span></span>
          </label>

          <div className="tl-cells">
            <div className="tl-cell">
              <div className="tl-cell-k">需求</div>
              <div className="tl-cell-v num">{v} V / {fmtI(i)}</div>
            </div>
            <div className="tl-cell">
              <div className="tl-cell-k">可选板卡</div>
              <div className={'tl-cell-v num' + (fit ? '' : ' tl-bad')}>{fit ? fit.id : '没有'}</div>
            </div>
            <div className="tl-cell">
              <div className="tl-cell-k">板卡上限</div>
              <div className="tl-cell-v num">{fit ? `±${fit.v} V / ${fit.pulse ? '100 A' : fmtI(fit.iMa)}` : '—'}</div>
            </div>
          </div>
        </div>
      </div>

      <p className="tl-note">产品页写的最大值不等于当前通道能直接达到的值：PVI3 的 100 A 只在限时脉冲下成立，DVI1 到 300 mA，DVI2 到 2 A。要 60 V 时三块板都接不住，因为它们的电压上限都只有 ±50 V。</p>
    </div>
  )
}
