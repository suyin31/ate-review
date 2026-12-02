import { forwardRef, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import HTMLFlipBook from 'react-pageflip'
import { chapters } from './chapters'
import './book.css'

type Props = { onEnter: (blockId?: string) => void }
type Flip = { pageFlip: () => { flip: (n: number) => void; flipNext: () => void; flipPrev: () => void; turnToPage: (n: number) => void } }

const TOTAL = chapters.length + 3 // 封面、目录、章节页、封底
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const isNarrow = () => typeof window !== 'undefined' && window.innerWidth < 760

const Page = forwardRef<HTMLDivElement, { cls?: string; no?: number; children: ReactNode }>(({ cls = '', no, children }, ref) => (
  <div ref={ref} className={'bk-page ' + cls}>
    <div className="bk-page-in">{children}</div>
    {no !== undefined && <footer className="bk-foot"><span>ATE 复习手册</span><span>{no}</span></footer>}
  </div>
))

function CoverFace({ hint = false }: { hint?: boolean }) {
  return <div className="bk-cover-face">
    <div className="bk-cover-kicker">ATE · 复习手册</div>
    <i className="bk-hair" />
    <div className="bk-cover-main">
      <h1 className="bk-cover-title">芯片测试<br />入门与实战</h1>
      <p className="bk-cover-sub">从一颗芯片做完，到把它测明白。</p>
    </div>
    <div className="bk-cover-ed">第一版 · 2026</div>
    {hint && <span className="bk-cover-hint" aria-hidden="true">翻开 →</span>}
    <span className="bk-mark" aria-hidden="true" />
  </div>
}

// 克隆书页推满视口；70% 时导航；纸色覆盖层挂 body，自行淡出移除
function pushIn(pageEl: HTMLElement | null, go: () => void) {
  if (!pageEl || reduced() || typeof pageEl.animate !== 'function') { go(); return }
  const r = pageEl.getBoundingClientRect()
  const vw = window.innerWidth, vh = window.innerHeight
  const clone = pageEl.cloneNode(true) as HTMLElement
  clone.classList.add('bk-push')
  Object.assign(clone.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' })
  document.body.appendChild(clone)
  const s = Math.max(vw / r.width, vh / r.height)
  const dx = vw / 2 - (r.left + r.width / 2), dy = vh / 2 - (r.top + r.height / 2)
  clone.animate([{ transform: 'none' }, { transform: `translate(${dx}px,${dy}px) scale(${s})` }], { duration: 520, easing: 'cubic-bezier(.25,.1,.25,1)', fill: 'forwards' })
  const veil = document.createElement('div')
  veil.className = 'bk-veil'
  window.setTimeout(() => { document.body.appendChild(veil); go() }, 364)
  window.setTimeout(() => {
    clone.remove()
    veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' })
    window.setTimeout(() => veil.remove(), 280)
  }, 540)
}

export default function BookStage({ onEnter }: Props) {
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(0)
  const [narrow, setNarrow] = useState(isNarrow)
  const book = useRef<Flip | null>(null)

  useEffect(() => {
    const onR = () => setNarrow(isNarrow())
    window.addEventListener('resize', onR)
    document.body.classList.add('bk-lock')
    return () => { window.removeEventListener('resize', onR); document.body.classList.remove('bk-lock') }
  }, [])

  const api = () => book.current?.pageFlip()
  const openBook = () => { setPage(1); setOpen(true) }
  const go = (n: number) => {
    if (n <= 0) { setOpen(false); setPage(0); return }
    if (!open) { setPage(Math.min(n, TOTAL - 1)); setOpen(true); return }
    api()?.flip(Math.min(n, TOTAL - 1))
  }
  const next = () => (open ? api()?.flipNext() : openBook())
  const prev = () => (page <= 1 ? go(0) : api()?.flipPrev())
  const enter = (id: string) => (e: MouseEvent<HTMLElement>) => {
    e.stopPropagation()
    pushIn((e.currentTarget as HTMLElement).closest('.bk-page'), () => onEnter(id))
  }

  const w = narrow ? Math.min(340, Math.round(window.innerWidth * 0.84)) : 420
  const h = narrow ? Math.round(w * 520 / 340) : 580
  const label = page === 0 ? '封面' : page === 1 ? '目录' : page === TOTAL - 1 ? '封底' : `第 ${page - 1} 章`

  return <div className="desk">
    <div className="bk-brand">ATE 复习手册 · 第一版</div>
    <div className={'bk-scene' + (open ? ' is-open' : '')}>
      {!open ? (
        <><div className="bk-contact" aria-hidden="true" />
        <div className="bk-body" role="button" tabIndex={0} aria-label="翻开手册"
          onClick={openBook} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBook() } }}>
          <div className="bk-shadow" aria-hidden="true" />
          <div className="bk-face bk-back" />
          <div className="bk-face bk-spine" />
          <div className="bk-face bk-fore" />
          <div className="bk-face bk-bottom" />
          <div className="bk-face bk-top" />
          <div className="bk-face bk-front"><CoverFace hint /></div>
        </div></>
      ) : (
        <div className="bk-open">
          <div className="bk-shadow" aria-hidden="true" />
          {/* @ts-expect-error react-pageflip 的类型要求全部可选参数 */}
          <HTMLFlipBook key={narrow ? 'p' : 'l'} ref={book} className="bk-flip" width={w} height={h} size="fixed"
            startPage={page} showCover usePortrait={narrow} drawShadow flippingTime={780} maxShadowOpacity={0.45}
            mobileScrollSupport={false} showPageCorners useMouseEvents clickEventForward swipeDistance={30}
            onFlip={(e: { data: number }) => setPage(e.data)}>
            <Page cls="bk-cover-page"><CoverFace /></Page>
            <Page cls="bk-toc" no={1}>
              <h2 className="bk-toc-title">目 录</h2>
              <ol>{chapters.map(c => <li key={c.id}><button type="button" onClick={enter(c.id)}>
                <span className="bk-toc-no">{c.no}</span><span className="bk-toc-name">{c.title}</span><i /><span className="bk-toc-n">{c.n} 节</span>
              </button></li>)}</ol>
              <p className="bk-toc-how">先读第一章打底；<br />其余四章按你手上的项目顺序翻。<br />每节末尾都有可点的交互电路，拖动参数看波形怎么变。</p>
            </Page>
            {chapters.map((c, i) => <Page key={c.id} cls="bk-chapter" no={i + 2}>
              <div className="bk-ch-kicker">CHAPTER {c.no}</div>
              <h2 className="bk-ch-title">{c.title}</h2>
              <p className="bk-ch-gist">{c.gist[0]}{c.gist[1]}</p>
              <div className="bk-ch-meta">{c.n} 节 · 约 {c.minutes} 分钟</div>
              <div className="bk-tags">{c.tags.map(t => <span key={t}>{t}</span>)}</div>
              <div className="bk-ch-end"><button type="button" className="bk-start" onClick={enter(c.id)}>开始学习 →</button></div>
            </Page>)}
            <Page cls="bk-backpage">
              <p className="bk-back-line">把每一个读数，都当成芯片在说话。</p>
              <small>内容整理自课程讲义与芯片数据手册</small>
            </Page>
          </HTMLFlipBook>
        </div>
      )}
    </div>
    <nav className="bk-ctrl" aria-label="翻页">
      <div className="bk-ctrl-mid">
        <button type="button" onClick={prev} disabled={page === 0} aria-label="上一页">‹</button>
        <span className="bk-ctrl-label">{label}</span>
        <button type="button" onClick={next} disabled={page >= TOTAL - 1} aria-label="下一页">›</button>
      </div>
      <div className="bk-dots">{Array.from({ length: TOTAL }, (_, i) =>
        <button type="button" key={i} className={i === page ? 'on' : ''} aria-label={`第 ${i + 1} 页`} onClick={() => go(i)} />)}</div>
      <button type="button" className="bk-skip" onClick={() => onEnter()}>直接进入学习台</button>
    </nav>
  </div>
}
