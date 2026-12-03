import { Suspense, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link, useParams } from 'react-router-dom'
import {
  blocks, blockOfChapter, doneCount, findChapter, isDone, neighbors, pad2, type Block,
} from '../lib/catalog.ts'
import { loadChapter, preloadChapter, type ChapterDoc } from '../lib/markdown.ts'
import { getCard, markLast, review } from '../lib/study.ts'
import { notifyStudyChange, useStudyVersion } from '../lib/useStudy.ts'
import { CloseIcon, usePanels } from '../components/Panels.tsx'
import { LabFallback, labs } from '../labs/registry.tsx'
import { labMeta } from '../labs/meta.ts'
import { loadFigure, type FigureSpec } from '../lib/figures.ts'
import Figure from '../components/rich/Figure.tsx'
import StudyBar, { type Grade } from '../components/rich/StudyBar.tsx'
import Quiz from '../components/rich/Quiz.tsx'
import FlashDeck from '../components/rich/FlashDeck.tsx'
import './reader.css'


function Check() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M2.5 6.2 5 8.6l4.5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** 章节导航：当前模块展开，其余模块折叠。 */
type Sections = { items: { id: string; text: string }[]; active: string; jump: (id: string) => void }

function Toc({ current, onPick, sections }: { current: string; onPick?: () => void; sections?: Sections }) {
  const block = blockOfChapter(current)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [secOpen, setSecOpen] = useState(false)
  useEffect(() => { setSecOpen(false) }, [current])
  const activeRef = useRef<HTMLAnchorElement>(null)
  useEffect(() => { activeRef.current?.scrollIntoView({ block: 'nearest' }) }, [current])
  if (!block) return null
  const ids = block.chapters.map(c => c.id)
  const done = doneCount(ids)
  const pct = ids.length ? Math.round((100 * done) / ids.length) : 0

  const rows = (b: Block) => (
    <ul className="toc-list">
      {b.chapters.map(c => {
        const active = c.id === current
        return (
          <li key={c.id}>
            <Link to={`/c/${c.id}`} ref={active ? activeRef : undefined} onClick={onPick}
              onMouseEnter={() => preloadChapter(c.id)} onFocus={() => preloadChapter(c.id)}
              className={'toc-item' + (active ? ' is-active' : '')} aria-current={active ? 'page' : undefined}>
              <span className="toc-num num">{isDone(c.id) ? <span className="toc-check"><Check /></span> : c.num}</span>
              <span className="toc-title">{c.title}</span>
            </Link>
            {active && sections && sections.items.length > 1 && (
              <button type="button" className="toc-sec-toggle" aria-expanded={secOpen}
                onClick={() => setSecOpen(v => !v)}>
                小节（<span className="num">{sections.items.length}</span>）<span className="toc-caret" aria-hidden="true">›</span>
              </button>
            )}
            {active && secOpen && sections && sections.items.length > 1 && (
              <ul className="toc-secs">
                {sections.items.map(t => (
                  <li key={t.id}>
                    <button type="button" className={'toc-sec' + (sections.active === t.id ? ' is-on' : '')}
                      onClick={() => { sections.jump(t.id); onPick?.() }}>{t.text}</button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        )
      })}
    </ul>
  )

  return (
    <nav className="toc" aria-label="章节目录">
      <div className="toc-head">
        <Link to={`/block/${block.id}`} className="toc-block" onClick={onPick}>
          <span className="num toc-block-num">{pad2(block.num)}</span> {block.title}
        </Link>
        <p className="toc-meta"><span className="num">{ids.length}</span> 章 · 已完成 <span className="num">{done}</span></p>
        <div className="bar toc-bar"><span style={{ width: `${pct}%` }} /></div>
      </div>
      {rows(block)}
      <p className="toc-sep micro">其他模块</p>
      {blocks.filter(b => b.id !== block.id).map(b => (
        <div key={b.id} className="toc-group">
          <button type="button" className="toc-fold" aria-expanded={!!open[b.id]}
            onClick={() => setOpen(o => ({ ...o, [b.id]: !o[b.id] }))}>
            <span className="num toc-num">{pad2(b.num)}</span>
            <span className="toc-title">{b.title}</span>
            <span className="toc-count num">{b.chapters.length}</span>
            <span className="toc-caret" aria-hidden="true">›</span>
          </button>
          {open[b.id] && rows(b)}
        </div>
      ))}
    </nav>
  )
}

export default function Chapter() {
  const { chapterId = '' } = useParams()
  const { openTerms, openTutor } = usePanels()
  useStudyVersion()
  const info = findChapter(chapterId)
  const block = blockOfChapter(chapterId)
  // 章节正文按需加载；loadedId 标记 doc 属于哪一章，切章时旧正文不会串到新章
  const [loaded, setLoaded] = useState<ChapterDoc | null>(null)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    loadChapter(chapterId).then(
      d => { if (!cancelled) { setLoaded(d); setLoadedId(chapterId) } },
      () => { if (!cancelled) { setLoaded(null); setLoadedId(chapterId) } },
    )
    return () => { cancelled = true }
  }, [chapterId])
  const loading = loadedId !== chapterId
  const doc = loading ? null : loaded
  const { prev, next } = neighbors(chapterId)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [progress, setProgress] = useState(0)
  const [section, setSection] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [labSlots, setLabSlots] = useState<{ el: Element; id: string }[]>([])
  const [due, setDue] = useState<{ id: string; at: Date; grade: Grade } | null>(null)
  const [figSlot, setFigSlot] = useState<{ el: Element; spec: FigureSpec } | null>(null)

  useEffect(() => {
    if (!info) return
    markLast(info.id)
    notifyStudyChange()
    window.scrollTo(0, 0)
    setDrawer(false)
  }, [info])

  // :::lab 占位 → 挂载实验组件（占位容器去掉自己的边框，交给组件）
  useLayoutEffect(() => {
    const root = bodyRef.current
    if (!root) { setLabSlots([]); return }
    const slots = [...root.querySelectorAll('.lab-embed[data-lab]')]
      .map(el => ({ el, id: el.getAttribute('data-lab') ?? '' }))
      .filter(s => s.id in labs)
    slots.forEach(s => s.el.classList.add('is-live'))
    setLabSlots(slots)
  }, [doc])

  // 图解 → 挂到正文中 anchor.h2 指定的小节标题前/后。
  // 用 layout effect：换章时旧 div 已随 innerHTML 重写被移除，需在绘制前先清空 portal。
  useLayoutEffect(() => {
    setFigSlot(null)
    if (!doc) return
    let cancelled = false
    loadFigure(chapterId).then(file => {
      const root = bodyRef.current
      if (cancelled || !file || !root) return
      const { anchor } = file.figure
      const h2 = [...root.querySelectorAll('h2')].find(h => (h.textContent || '').trim() === anchor.h2)
      const div = document.createElement('div')
      div.className = 'fig-slot'
      if (h2) {
        if (anchor.pos === 'before') h2.before(div)
        else h2.after(div)
      } else {
        console.warn('[figure] anchor missing', chapterId, anchor.h2)
        root.append(div)
      }
      setFigSlot({ el: div, spec: file.figure })
    })
    return () => { cancelled = true }
  }, [doc, chapterId])

  // 阅读进度 + 当前小节
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      setProgress(max > 0 ? Math.min(100, (100 * window.scrollY) / max) : 0)
      const heads = bodyRef.current?.querySelectorAll<HTMLElement>('h2[id]') ?? []
      let cur = ''
      for (const h of heads) if (h.getBoundingClientRect().top < 140) cur = h.id
      setSection(cur)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll) }
  }, [doc])

  // 手机端只保留章节顶栏：隐藏全局导航（见 reader.css body.is-reading）
  useEffect(() => {
    document.body.classList.add('is-reading')
    return () => document.body.classList.remove('is-reading')
  }, [])

  useEffect(() => {
    if (!drawer) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawer])

  // 复制按钮（事件委托，覆盖代码卡与参数卡）
  const onBodyClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-copy]')
    if (!btn) return
    const host = btn.closest('.code-card, .param-call, .table-code-item')
    const text = host?.querySelector('code')?.textContent ?? ''
    const done = () => {
      btn.textContent = '已复制'
      btn.classList.add('is-copied')
      window.setTimeout(() => { btn.textContent = '复制'; btn.classList.remove('is-copied') }, 1200)
    }
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => {})
  }

  const jump = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setSection(id)
  }

  if (!info || !block) {
    return (
      <main className="page page-enter reader-missing">
        <p className="eyebrow">Chapter {chapterId}</p>
        <h1>未找到章节</h1>
        <p><Link to="/" className="link-accent">← 返回首页</Link></p>
      </main>
    )
  }

  const learned = getCard(info.id).reps > 0
  const keywords = (doc?.meta.keywords.length ? doc.meta.keywords : info.keywords).slice(0, 3)
  const rate = (g: Grade) => {
    const at = review(info.id, g)
    setDue({ id: info.id, at, grade: g })
    notifyStudyChange()
  }
  const sections: Sections | undefined = doc ? { items: doc.toc, active: section, jump } : undefined
  const shownDue = due?.id === info.id ? due : null
  // 章节声明了 lab 但正文没有 :::lab 占位时，把实验接在正文末尾（数据线重洗后也不会丢）
  const trailingLab = !loading && info.lab && labs[info.lab] && !(doc?.html.includes(`data-lab="${info.lab}"`)) ? info.lab : null
  const TrailingLab = trailingLab ? labs[trailingLab] : null

  return (
    <>
      <div className="read-progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>

      <div className="m-bar">
        <Link to="/" className="m-back" aria-label="返回首页">‹</Link>
        <span className="m-title"><span className="num">{info.num}</span> {info.title}</span>
        <span className="m-dot" aria-hidden="true">·</span>
        <button type="button" className="m-btn" onClick={() => setDrawer(true)} aria-expanded={drawer}>目录</button>
        <span className="m-dot" aria-hidden="true">·</span>
        <button type="button" className="m-btn" onClick={openTutor}>助教</button>
        <span className="m-dot" aria-hidden="true">·</span>
        <button type="button" className="m-btn" onClick={openTerms}>术语</button>
      </div>

      <div className="page reader page-enter" key={info.id}>
        <aside className="reader-side">
          <Toc current={info.id} sections={sections} />
        </aside>

        <article className="reader-main">
          <header className="ch-head">
            <p className="eyebrow ch-eyebrow">
              <Link to={`/block/${block.id}`}>{pad2(block.num)} · {block.title}</Link>
            </p>
            <h1 className="ch-title"><span className="num">{info.num}</span> {info.title}</h1>
            {info.question && <p className="ch-q">{info.question}</p>}
            <div className="ch-meta">
              <span className="ch-min"><span className="num">{doc?.meta.minutes || info.minutes}</span> 分钟</span>
              {keywords.map(k => <span className="chip" key={k}>{k}</span>)}
              <span className={'ch-state' + (learned ? ' is-done' : '')}>
                <i aria-hidden="true" />{learned ? '已完成' : '未学'}
              </span>
            </div>
          </header>

          {doc
            ? <div className="prose" ref={bodyRef} onClick={onBodyClick} dangerouslySetInnerHTML={{ __html: doc.html }} />
            : loading
              ? (
                <div className="prose prose-skeleton" aria-busy="true" aria-label="正文加载中">
                  <span /><span /><span /><span />
                </div>
              )
              : <p className="prose ch-empty">本章内容整理中。</p>}
          {labSlots.map(({ el, id }) => {
            const Lab = labs[id]
            return createPortal(<Suspense fallback={<LabFallback />}><Lab /></Suspense>, el, id)
          })}
          {doc && figSlot && createPortal(<Figure spec={figSlot.spec} />, figSlot.el)}
          {trailingLab && TrailingLab && (
            <section className="ch-lab">
              <h2 className="ch-lab-title">动手试试：{labMeta(trailingLab)?.name}</h2>
              <p className="ch-lab-desc">{labMeta(trailingLab)?.desc}</p>
              <div className="lab-embed is-live"><Suspense fallback={<LabFallback />}><TrailingLab /></Suspense></div>
            </section>
          )}

          <Quiz chapterId={info.id} />
          <FlashDeck chapterId={info.id} />

          <nav className="pager" aria-label="上一章与下一章">
            {prev ? (
              <Link to={`/c/${prev.id}`} className="pager-card"
                onMouseEnter={() => preloadChapter(prev.id)} onFocus={() => preloadChapter(prev.id)}>
                <span className="micro">← 上一章</span>
                <span className="pager-title"><span className="num">{prev.num}</span> {prev.title}</span>
              </Link>
            ) : <span />}
            {next ? (
              <Link to={`/c/${next.id}`} className="pager-card pager-next"
                onMouseEnter={() => preloadChapter(next.id)} onFocus={() => preloadChapter(next.id)}>
                <span className="micro">下一章 →</span>
                <span className="pager-title"><span className="num">{next.num}</span> {next.title}</span>
              </Link>
            ) : <span />}
          </nav>

          <StudyBar chapterId={info.id} due={shownDue} onRate={rate} />
        </article>
      </div>

      {drawer && (
        <div className="overlay drawer-mask" onMouseDown={e => { if (e.target === e.currentTarget) setDrawer(false) }}>
          <div className="drawer" role="dialog" aria-modal="true" aria-label="目录">
            <div className="sheet-head">
              <h2>目录</h2>
              <button className="sheet-close" onClick={() => setDrawer(false)} aria-label="关闭"><CloseIcon /></button>
            </div>
            <div className="drawer-body">
              <Toc current={info.id} sections={sections} onPick={() => setDrawer(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}

