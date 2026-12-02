import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import blocks from '../data/blocks.json'
import { blockStats, getCard, lastChapter } from '../lib/study.ts'
import './spread.css'

type Block = (typeof blocks)[number]
type Chapter = Block['chapters'][number]

const pad2 = (n: number) => String(n).padStart(2, '0')
const blockMinutes = (b: Block) => b.chapters.reduce((s, c) => s + (c.minutes ?? 0), 0)

function initialBlockIndex() {
  const last = lastChapter()
  const i = last ? blocks.findIndex((b) => b.chapters.some((c) => c.id === last)) : -1
  return i >= 0 ? i : 0
}

export type SpreadProps = {
  leaving?: boolean
  onEnter: (chapterId: string) => void
  onClose: () => void
  onLab: (labId: string) => void
}

export function Spread({ leaving = false, onEnter, onClose, onLab }: SpreadProps) {
  const [blockIdx, setBlockIdx] = useState(initialBlockIndex)
  const [chapterId, setChapterId] = useState<string | null>(null)
  const [fading, setFading] = useState(false)
  // 挂载后 450ms 内不接收指针事件，防止打开书的那次点击穿透进来
  const [arming, setArming] = useState(true)
  const timer = useRef<number | undefined>(undefined)
  const last = useMemo(() => lastChapter(), [])

  const block = blocks[blockIdx]
  const chapter: Chapter | undefined = chapterId ? block.chapters.find((c) => c.id === chapterId) : undefined

  const stats = useMemo(() => blocks.map((b) => blockStats(b.id)), [])
  const learned = useMemo(() => new Set(blocks.flatMap((b) => b.chapters).filter((c) => getCard(c.id).reps > 0).map((c) => c.id)), [])

  /** 右页内容：淡出 120ms → 换内容 → 淡入 180ms */
  const swap = useCallback((apply: () => void) => {
    window.clearTimeout(timer.current)
    setFading(true)
    timer.current = window.setTimeout(() => {
      apply()
      setFading(false)
    }, 120)
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    const t = window.setTimeout(() => setArming(false), 450)
    return () => window.clearTimeout(t)
  }, [])

  const selectBlock = (i: number) => {
    if (i === blockIdx && !chapterId) return
    swap(() => {
      setBlockIdx(i)
      setChapterId(null)
    })
  }
  const openChapter = (id: string) => swap(() => setChapterId(id))
  const back = useCallback(() => swap(() => setChapterId(null)), [swap])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (chapterId) back()
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [chapterId, back, onClose])

  return (
    <div className={'spread-layer' + (leaving ? ' is-leaving' : '') + (arming ? ' is-arming' : '')}>
      <button type="button" className="spread-close" onClick={onClose}>
        合上书本
      </button>

      <div className="spread" role="dialog" aria-label="目录">
        {/* 左页：块目录 */}
        <section className="spread__page spread__left" aria-label="目录">
          <header className="spread__head">
            <span className="spread__eyebrow">目录</span>
            <span className="spread__eyebrow spread__eyebrow--en">CONTENTS</span>
          </header>
          <ol className="toc">
            {blocks.map((b, i) => (
              <li key={b.id} className="toc__item">
                <button
                  type="button"
                  className={'toc__row' + (i === blockIdx ? ' is-current' : '')}
                  aria-current={i === blockIdx ? 'true' : undefined}
                  onClick={() => selectBlock(i)}
                >
                  <span className="toc__num">{pad2(b.num)}</span>
                  <span className="toc__body">
                    <span className="toc__title">{b.title}</span>
                    <span className="toc__meta">
                      {b.chapters.length} 章 · 约 {blockMinutes(b)} 分钟
                    </span>
                  </span>
                  <span className="toc__bar" aria-label={`已学 ${stats[i].percent}%`}>
                    <span style={{ height: `${stats[i].percent}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="spread__lablink" onClick={() => onLab('pushpull')}>
            交互电路演示 ›
          </button>
          <footer className="spread__folio">— 1 —</footer>
        </section>

        {/* 右页：章列表 / 章封面 */}
        <section className="spread__page spread__right" aria-live="polite">
          <div className={'spread__content' + (fading ? ' is-fading' : '')}>
            {chapter ? (
              <div className="ch-cover">
                <button type="button" className="ch-cover__back" onClick={back} aria-label="返回章列表">
                  ← <span>{block.title}</span>
                </button>
                <div className="ch-cover__main">
                  <p className="ch-cover__num">{chapter.num ?? chapter.id}</p>
                  <h2 className="ch-cover__title">{chapter.title}</h2>
                  <p className="ch-cover__q">{chapter.question}</p>
                  <ul className="ch-cover__chips">
                    {(chapter.keywords ?? []).slice(0, 3).map((k) => (
                      <li key={k}>{k}</li>
                    ))}
                  </ul>
                  <p className="ch-cover__meta">
                    约 {chapter.minutes} 分钟 · 第 {block.num} 部分{chapter.ready ? '' : ' · 内容整理中'}
                  </p>
                  {chapter.lab && <p className="ch-cover__lab">本章含交互演示</p>}
                </div>
                <p className="ch-cover__hint">读完后可以自评掌握程度</p>
                <button type="button" className="ch-cover__go" onClick={() => onEnter(chapter.id)}>
                  开始学习 →
                </button>
              </div>
            ) : (
              <>
                <header className="spread__head spread__head--block">
                  <span className="spread__eyebrow">第 {block.num} 部分</span>
                  <h2 className="spread__blocktitle">{block.title}</h2>
                </header>
                <ol className="chs">
                  {block.chapters.slice(0, 13).map((c) => (
                    <li key={c.id}>
                      <button type="button" className="chs__row" onClick={() => openChapter(c.id)}>
                        <span className="chs__num">{c.num ?? c.id}</span>
                        <span className="chs__title">{c.title}</span>
                        <span className="chs__min">{c.minutes} 分钟</span>
                        <span
                          className={
                            'chs__dot' +
                            (c.id === last ? ' is-last' : learned.has(c.id) ? ' is-done' : c.ready ? '' : ' is-pending')
                          }
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </div>

          {/* 手机：块标签 */}
          <nav className="spread__tabs" aria-label="切换部分">
            {blocks.map((b, i) => (
              <button
                key={b.id}
                type="button"
                className={i === blockIdx ? 'is-current' : ''}
                aria-current={i === blockIdx ? 'true' : undefined}
                aria-label={b.title}
                onClick={() => selectBlock(i)}
              >
                {pad2(b.num)}
              </button>
            ))}
          </nav>
        </section>
      </div>
    </div>
  )
}

export default Spread
