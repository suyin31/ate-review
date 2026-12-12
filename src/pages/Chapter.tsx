import { Suspense, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  blocks, blockOfChapter, doneCount, findChapter, isDone, neighbors, pad2, type Block,
} from '../lib/catalog.ts'
import { loadChapter, preloadChapter, type ChapterDoc } from '../lib/markdown.ts'
import { markLast, review } from '../lib/study.ts'
import { notifyStudyChange, useStudyVersion } from '../lib/useStudy.ts'
import { CloseIcon, usePanels } from '../components/Panels.tsx'
import { LabFallback, labs } from '../labs/registry.tsx'
import { labMeta } from '../labs/meta.ts'
import { loadFigure, type FigureSpec } from '../lib/figures.ts'
import Figure from '../components/rich/Figure.tsx'
import StudyBar, { type Grade } from '../components/rich/StudyBar.tsx'
import Quiz from '../components/rich/Quiz.tsx'
import FlashDeck from '../components/rich/FlashDeck.tsx'
import { useReading } from '../components/reading/useReading.ts'
import './reader.css'


function Check() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M2.5 6.2 5 8.6l4.5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** 章节导航：当前模块展开，其余模块折叠。 */
// 与 loadChapter 共用同一份懒加载模块，按原文而非 HTML 计算字节。
const sources = import.meta.glob<string>('../data/chapters/*.md', { query: '?raw', import: 'default' })
type ReadingDoc = ChapterDoc & { long: boolean; conclusion: string }

function prepare(doc: ChapterDoc, raw: string): ReadingDoc {
  const template = document.createElement('template')
  template.innerHTML = doc.html
  const root = template.content
  const conclusion = root.querySelector('.conclusion')
  conclusion?.remove()
  root.querySelectorAll('h2[id]').forEach(h => {
    const button = document.createElement('button')
    button.className = 'section-anchor'
    button.dataset.anchor = h.id
    button.title = '复制小节链接'
    button.setAttribute('aria-label', '复制小节链接：' + h.textContent)
    h.append(button)
  })

  // 5.5 的参数卡把第四列提成了风险提示。按原列序重组，保留行内代码与窄屏标签。
  const cards = doc.meta.id === '5.5' && root.querySelector('.param-cards')
  if (cards) {
    const wrap = document.createElement('div')
    wrap.className = 'table-wrap'
    const table = document.createElement('table')
    table.className = 'data-table'
    const head = table.createTHead().insertRow()
    const body = table.createTBody()
    cards.querySelectorAll('.param-card').forEach((card, index) => {
      const labels = [...card.querySelectorAll('dt'), card.querySelector('.param-risk-label')]
      const values = [...card.querySelectorAll('dd'), card.querySelector('.param-risk-body')]
      const row = body.insertRow()
      values.forEach((value, i) => {
        const label = labels[i]?.textContent ?? ''
        if (!index) {
          const th = document.createElement('th')
          th.scope = 'col'
          th.textContent = label
          head.append(th)
        }
        const cell = row.insertCell()
        cell.dataset.label = label
        const title = card.querySelector('.param-title')
        if (!i && title) cell.append(...title.childNodes, '，')
        if (value) cell.append(...value.childNodes)
      })
    })
    wrap.append(table)
    cards.replaceWith(wrap)
  }
  return { ...doc, html: template.innerHTML, conclusion: conclusion?.outerHTML ?? '',
    long: new TextEncoder().encode(raw).length >= 15000 }
}

type Sections = { items: ChapterDoc['toc']; active: string; jump: (id: string) => void; long: boolean }

function groupLabel(items: ChapterDoc['toc'], i: number) {
  const group = [0, 1, 2, 3].findIndex(n => Math.round(n * items.length / 4) === i)
  if (group < 0) return ''
  const text = items.slice(i, i + 2).map(t => t.text).join(' ')
  const topic = text.match(/失效原因|测量系统|重复性|标记线|接地与屏蔽|读数和单位|判限|释放引脚|工位取值/)?.[0]
  return '一二三四'[group] + '、' + (topic ?? items[i].text.slice(0, 6))
}

function Toc({ current, onPick, sections }: { current: string; onPick?: () => void; sections?: Sections }) {
  const tocId = useId()
  const block = blockOfChapter(current)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [secOpen, setSecOpen] = useState(false)
  useEffect(() => { setSecOpen(!!sections?.long || !!onPick) }, [current, sections?.long, !!onPick])
  const activeRef = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    const item = activeRef.current
    const sidebar = item?.closest('.reader-side, .drawer-body')
    if (item && sidebar) sidebar.scrollTop = item.getBoundingClientRect().top - sidebar.getBoundingClientRect().top - 120
  }, [current])
  if (!block) return null
  const ids = block.chapters.map(c => c.id)
  const done = doneCount(ids)
  const pct = ids.length ? Math.round((100 * done) / ids.length) : 0

  const rows = (b: Block) => (
    <ul id={tocId + b.id} className="toc-list">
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
              <button type="button" className="toc-sec-toggle" aria-expanded={secOpen} aria-controls={secOpen ? tocId + '-sections' : undefined}
                onClick={() => setSecOpen(v => !v)}>
                小节（<span className="num">{sections.items.length}</span>）<span className="toc-caret" aria-hidden="true">›</span>
              </button>
            )}
            {active && secOpen && sections && sections.items.length > 1 && (
              <ul id={tocId + '-sections'} className="toc-secs">
                {sections.items.map((t, i) => (
                  <li key={t.id}>
                    {sections.long && <strong className="toc-topic">{groupLabel(sections.items, i)}</strong>}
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
          <button type="button" className="toc-fold" aria-expanded={!!open[b.id]} aria-controls={open[b.id] ? tocId + b.id : undefined}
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
  return <Reader key={chapterId} chapterId={chapterId} />
}

function Reader({ chapterId }: { chapterId: string }) {
  const { openSearch, openTutor } = usePanels()
  useStudyVersion()
  const info = findChapter(chapterId)
  const block = blockOfChapter(chapterId)
  // 章节正文按需加载；loadedId 标记 doc 属于哪一章，切章时旧正文不会串到新章
  const [loaded, setLoaded] = useState<ReadingDoc | null>(null)
  const [loadedId, setLoadedId] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    Promise.all([loadChapter(chapterId), sources[`../data/chapters/${chapterId}.md`]?.()])
      .then(([d, raw]) => d && prepare(d, raw ?? '')).then(
      d => { if (!cancelled) { setLoaded(d); setLoadedId(chapterId) } },
      () => { if (!cancelled) { setLoaded(null); setLoadedId(chapterId) } },
    )
    return () => { cancelled = true }
  }, [chapterId])
  const loading = loadedId !== chapterId
  const doc = loading ? null : loaded
  const { prev, next } = neighbors(chapterId)
  const bodyRef = useRef<HTMLDivElement>(null)
  const { progress, section, previous, resume, jump } = useReading(chapterId, doc, bodyRef)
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

  const { hash, search } = useLocation()
  const sec = new URLSearchParams(search).get('sec')
  const [quote, setQuote] = useState<{ x: number; y: number; text: string } | null>(null)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 1500)
    return () => clearTimeout(timer)
  }, [notice])

  // HashRouter 的第二个井号属于路由内的 hash，等正文渲染后再定位。
  useEffect(() => {
    if (sec !== null) {
      if (!doc || !bodyRef.current) return
      const heading = [...bodyRef.current.querySelectorAll('h2')].find(h => h.textContent.trim() === sec)
      if (!heading) return
      let timer: number | undefined
      const frame = requestAnimationFrame(() => {
        heading.scrollIntoView({ block: 'start' })
        heading.classList.add('is-flash')
        timer = window.setTimeout(() => heading.classList.remove('is-flash'), 1600)
      })
      return () => {
        cancelAnimationFrame(frame)
        window.clearTimeout(timer)
        heading.classList.remove('is-flash')
      }
    }
    const target = doc?.toc.find(t => '#' + t.id === hash)
    if (!target) return
    const frame = requestAnimationFrame(() => document.getElementById(target.id)?.scrollIntoView())
    return () => cancelAnimationFrame(frame)
  }, [doc, hash, figSlot, sec])

  useEffect(() => {
    const root = bodyRef.current
    if (!root || !doc) return
    const update = () => {
      const selection = window.getSelection()
      if (!selection?.rangeCount || selection.isCollapsed) return setQuote(null)
      const range = selection.getRangeAt(0)
      if (!root.contains(range.commonAncestorContainer)) return setQuote(null)
      const chars = Array.from(selection.toString().trim())
      if (chars.length < 5) return setQuote(null)
      const rect = range.getBoundingClientRect()
      const mobile = matchMedia('(max-width: 960px)').matches
      const y = mobile ? rect.bottom + 8 : rect.top - 44
      if (y < 0 || y > innerHeight - 36) return setQuote(null)
      const x = Math.max(48, Math.min(innerWidth - 48, rect.left + rect.width / 2))
      const head = [...root.querySelectorAll('h2[id]')].findLast(h => range.comparePoint(h, 0) <= 0)
      const title = doc.toc.find(t => t.id === head?.id)?.text ?? doc.meta.title
      setQuote({ x, y, text: `【${chapterId} · ${title}】「${chars.slice(0, 120).join('')}」\n` })
    }
    document.addEventListener('selectionchange', update)
    window.addEventListener('scroll', update, { passive: true })
    return () => {
      document.removeEventListener('selectionchange', update)
      window.removeEventListener('scroll', update)
    }
  }, [doc, chapterId])

  // 目录按钮独占一列。右边缘放不下的标签整枚淡出，避免截断文字。
  const chipsRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const chips = chipsRef.current
    const more = chips?.nextElementSibling
    if (!chips || !more) return
    const resize = new ResizeObserver(() => {
      chips.style.scrollPaddingRight = more.getBoundingClientRect().width + 12 + 'px'
    })
    resize.observe(more)
    const edges = new IntersectionObserver(entries => {
      for (const entry of entries) {
        entry.target.toggleAttribute('data-clipped', entry.intersectionRatio < .999)
      }
    }, { root: chips, rootMargin: '0px -12px 0px 0px', threshold: [0, .999] })
    for (const chip of chips.children) edges.observe(chip)
    return () => { edges.disconnect(); resize.disconnect() }
  }, [doc])

  // 按 iframe 内容自身高度收放，避免 documentElement.scrollHeight 把旧视口高度当成内容高度。
  useEffect(() => {
    const root = bodyRef.current
    if (!root || !info?.lab) return
    let contentSize: ResizeObserver | undefined
    const frameStyle = () => {
      const frame = root.querySelector<HTMLIFrameElement>('[data-lab="pushpull"] iframe')
      const inner = frame?.contentDocument
      const stage = inner?.getElementById('stage')
      const controls = inner?.getElementById('controls')
      if (!frame || !inner || !stage || !controls) return
      contentSize?.disconnect()
      if (!matchMedia('(max-width: 720px)').matches) {
        if (stage.previousElementSibling !== controls) stage.before(controls)
        frame.style.removeProperty('--reading-frame-height')
        return
      }
      if (stage.nextElementSibling !== controls) stage.after(controls)
      const measure = () => {
        const height = Math.ceil(inner.body.getBoundingClientRect().height)
        if (height) frame.style.setProperty('--reading-frame-height', height + 'px')
      }
      measure()
      contentSize = new ResizeObserver(measure)
      contentSize.observe(inner.body)
    }
    const wrapCircuit = () => {
      const svg = root.querySelector('[data-lab="ldo"] .v-lab > .lab-circuit')
      const scope = svg?.nextElementSibling
      if (!svg || !scope?.querySelector('.lab-scope')) return
      const group = document.createElement('div')
      group.className = 'reading-circuit'
      svg.before(group)
      group.append(svg, scope)
    }
    const observer = new MutationObserver(wrapCircuit)
    const lab = root.querySelector('[data-lab="ldo"]')
    if (lab) observer.observe(lab, { childList: true })
    wrapCircuit()
    frameStyle()
    root.addEventListener('load', frameStyle, true)
    window.addEventListener('resize', frameStyle)
    return () => {
      observer.disconnect()
      contentSize?.disconnect()
      root.removeEventListener('load', frameStyle, true)
      window.removeEventListener('resize', frameStyle)
    }
  }, [doc, info])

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
    const anchor = (e.target as Element).closest<HTMLButtonElement>('[data-anchor]')
    if (anchor) {
      const url = new URL(window.location.href)
      url.hash = `/c/${chapterId}#${anchor.dataset.anchor}`
      if (!navigator.clipboard?.writeText) setNotice('剪贴板不可用')
      else navigator.clipboard.writeText(url.href).then(() => setNotice('已复制'), () => setNotice('复制失败'))
      return
    }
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

  if (!info || !block) {
    return (
      <main id="main" tabIndex={-1} className="page page-enter reader-missing">
        <p className="eyebrow">Chapter {chapterId}</p>
        <h1>未找到章节</h1>
        <p><Link to="/" className="link-accent">← 返回首页</Link></p>
      </main>
    )
  }

  const active = Math.max(0, doc?.toc.findIndex(t => t.id === section) ?? 0)
  const rate = (g: Grade) => {
    const at = review(info.id, g)
    setDue({ id: info.id, at, grade: g })
    notifyStudyChange()
  }
  const sections: Sections | undefined = doc ? { items: doc.toc, active: section, jump, long: doc.long } : undefined
  const shownDue = due?.id === info.id ? due : null
  // 章节声明了 lab 但正文没有 :::lab 占位时，把实验接在正文末尾（数据线重洗后也不会丢）
  const trailingLab = !loading && info.lab && labs[info.lab] && !(doc?.html.includes(`data-lab="${info.lab}"`)) ? info.lab : null
  const TrailingLab = trailingLab ? labs[trailingLab] : null

  return (
    <>
      {quote && (
        <button className="ask-selection" style={{ left: quote.x, top: quote.y }}
          onPointerDown={e => e.preventDefault()} onClick={() => {
            openTutor(quote.text)
            window.getSelection()?.removeAllRanges()
            setQuote(null)
          }}>问助教</button>
      )}
      {notice && <div className="anchor-notice" role="status">{notice}</div>}
      <div className="read-progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>

      <div className="m-bar">
        <Link to="/" className="m-back" aria-label="返回首页">‹</Link>
        <span className="m-title"><span className="num">{info.num}</span> {info.title}</span>
        <span className="m-dot" aria-hidden="true">·</span>
        <button type="button" className="m-btn" onClick={() => setDrawer(true)} aria-expanded={drawer} aria-controls={drawer ? 'reader-drawer' : undefined}>目录</button>
        <span className="m-dot" aria-hidden="true">·</span>
        <button type="button" className="m-btn" onClick={openSearch}>搜索</button>
        <span className="m-dot" aria-hidden="true">·</span>
        <button type="button" className="m-btn" onClick={openTutor}>助教</button>
      </div>

      <main id="main" tabIndex={-1} className="page reader page-enter" key={info.id}>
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
            {doc && (
              <div className="ch-overview">
                <div className="ch-meta">
                  约 {doc.meta.minutes || info.minutes} 分钟 · {doc.toc.length} 个小节{info.lab && ' · 含交互电路'}
                </div>
                {doc.conclusion && <div dangerouslySetInnerHTML={{ __html: doc.conclusion }} />}
                <nav className="section-nav" aria-label="本章小节">
                  <div className="ch-chips" ref={chipsRef}
                    onFocus={e => e.target.scrollIntoView({ block: 'nearest', inline: 'center' })}>
                  {doc.toc.map((t, i) => (
                    <button key={t.id} className={i < active ? 'passed' : ''}
                      aria-current={i === active ? 'location' : undefined} onClick={() => jump(t.id)}>{t.text}</button>
                  ))}
                  </div>
                  <button className="all-sections" aria-expanded={drawer} aria-controls={drawer ? 'reader-drawer' : undefined} onClick={() => setDrawer(true)}>全部 {doc.toc.length} 节 ›</button>
                </nav>
                {previous && <button className="ch-continue" onClick={resume}>上次读到：{previous.text} · 继续</button>}
              </div>
            )}
          </header>
          {doc?.long && (
            <div className="ch-position">
              {progress >= 100 ? '已读完' : `第 ${active + 1}/${doc.toc.length} 节 · ${doc.toc[active]?.text}`}
              <span style={{ width: `${progress}%` }} />
            </div>
          )}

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

          <StudyBar chapterId={info.id} due={shownDue} onRate={rate} />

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

        </article>
      </main>

      {drawer && (
        <div className="overlay drawer-mask" onMouseDown={e => { if (e.target === e.currentTarget) setDrawer(false) }}>
          <div id="reader-drawer" className="drawer" role="dialog" aria-modal="true" aria-label="目录">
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

