import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams } from 'react-router-dom'
import TopBar, { ReadingProgress } from '../app/TopBar.tsx'
import blocks from '../data/blocks.json'
import { loadChapter } from '../lib/markdown.ts'
import { blockStats, getCard, markLast, review } from '../lib/study.ts'
import { labs } from '../labs/registry.tsx'
import './reader.css'

const order = blocks.flatMap(b => b.chapters.map((c, i) => ({ id: c.id, block: b, index: i })))

const ratings = [
  { key: 'again', label: '忘了' },
  { key: 'hard', label: '模糊' },
  { key: 'good', label: '记得' },
] as const
type RatingKey = (typeof ratings)[number]['key']

function dueLabel(due: Date) {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((day(due) - day(new Date())) / 86400000)
  if (diff <= 0) return '今天'
  if (diff === 1) return '明天'
  if (diff === 2) return '后天'
  return diff + ' 天后'
}

function withLabCards(html: string) {
  return html.replace(/<div class="lab-embed" data-lab="([^"]*)"><\/div>/g, (_m, lab: string) =>
    Object.hasOwn(labs, lab)
      ? '<div class="lab-embed is-live" data-lab="' + lab + '"></div>'
      : '<div class="lab-embed" data-lab="' + lab + '">'
    + '<div class="lab-embed-title">交互演示</div>'
    + '<p class="lab-embed-desc">本节配套的可交互电路，拖动参数即可观察测量结果的变化。</p>'
      + '<div class="lab-embed-stage">电路载入中</div></div>')
}

export default function ChapterPage() {
  const { chapterId = '' } = useParams()
  return <ChapterView key={chapterId} id={chapterId} />
}

function ChapterView({ id }: { id: string }) {
  const navigate = useNavigate()
  const doc = useMemo(() => loadChapter(id), [id])
  const pos = order.find(o => o.id === id)
  const next = pos ? order[order.indexOf(pos) + 1] : undefined
  const html = useMemo(() => (doc ? withLabCards(doc.html) : ''), [doc])

  const [learned, setLearned] = useState(() => getCard(id).reps > 0)
  const [picked, setPicked] = useState<RatingKey | null>(null)
  const [nextDue, setNextDue] = useState<string | null>(null)
  const [percent, setPercent] = useState(() => (pos ? blockStats(pos.block.id).percent : 0))
  const [progress, setProgress] = useState(0)
  const [active, setActive] = useState<string | null>(doc?.toc[0]?.id ?? null)
  const articleRef = useRef<HTMLElement>(null)
  const [labHosts, setLabHosts] = useState<{ el: HTMLElement; id: string }[]>([])

  useEffect(() => {
    const root = articleRef.current
    if (!root) return
    const found = Array.from(root.querySelectorAll<HTMLElement>('.lab-embed[data-lab]'))
      .map(el => ({ el, id: el.dataset.lab ?? '' }))
      .filter(h => Object.hasOwn(labs, h.id))
    setLabHosts(found)
    return () => setLabHosts([])
  }, [html])

  useEffect(() => {
    if (!doc) return
    document.title = doc.meta.title + ' · ATE 复习台'
    markLast(id)
    window.scrollTo(0, 0)
  }, [doc, id])

  useEffect(() => {
    if (!doc) return
    let frame = 0
    const update = () => {
      frame = 0
      const el = document.documentElement
      const max = el.scrollHeight - window.innerHeight
      setProgress(max > 0 ? (window.scrollY / max) * 100 : 100)
      let current = doc.toc[0]?.id ?? null
      for (const item of doc.toc) {
        const h = document.getElementById(item.id)
        if (h && h.getBoundingClientRect().top <= 140) current = item.id
      }
      setActive(current)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [doc])

  if (!doc) {
    return (
      <div className="chapter-missing">
        <p>这一章还没写好</p>
        <button type="button" className="pill-btn" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>返回</button>
      </div>
    )
  }

  const { meta, toc } = doc
  const rate = (key: RatingKey) => {
    const due = review(id, key)
    setPicked(key)
    setNextDue(dueLabel(due))
    setLearned(true)
    if (pos) setPercent(blockStats(pos.block.id).percent)
  }
  const jump = (target: string) => {
    const h = document.getElementById(target)
    if (!h) return
    const top = h.getBoundingClientRect().top + window.scrollY - 72
    window.scrollTo({ top, behavior: 'smooth' })
  }

  return (
    <div className="chapter-page">
      <TopBar blockId={pos?.block.id} title={meta.title} percent={percent} />
      <ReadingProgress value={progress} />
      <div className="reader">
        <aside className="reader-toc">
          {toc.length > 0 && <>
            <div className="reader-toc-label">本节目录</div>
            <ul>
              {toc.map(item => (
                <li key={item.id} className={item.id === active ? 'is-active' : undefined}>
                  <a href={'#' + item.id} onClick={e => { e.preventDefault(); jump(item.id) }}>{item.text}</a>
                </li>
              ))}
            </ul>
          </>}
        </aside>

        <main className="reader-main">
          {pos && <div className="reader-eyebrow">第 {pos.block.num} 部分 · 第 {pos.index + 1} 章 / 共 {pos.block.chapters.length} 章</div>}
          <h1 className="reader-title">{meta.title}</h1>
          {meta.question && <p className="reader-question">{meta.question}</p>}
          <div className="reader-meta">
            <span>约 {meta.minutes} 分钟</span>
            {meta.keywords.length > 0 && <span className="reader-dot" aria-hidden="true">·</span>}
            {meta.keywords.slice(0, 3).map(k => <span key={k} className="chip">{k}</span>)}
            <span className="reader-dot" aria-hidden="true">·</span>
            <span className="reader-status"><i className={learned ? 'dot dot-on' : 'dot'} />{learned ? '已学' : '未学'}</span>
          </div>
          <hr className="reader-rule" />

          <article ref={articleRef} className="prose" dangerouslySetInnerHTML={{ __html: html }} />
          {labHosts.map(({ el, id: labId }, i) => {
            const Lab = labs[labId]
            return createPortal(<Lab />, el, labId + '-' + i)
          })}

          <hr className="reader-rule" />
          <section className="recall">
            <h2 className="recall-q">这一节记住了吗？</h2>
            <div className="recall-btns">
              {ratings.map(r => (
                <button key={r.key} type="button" className={'pill-btn' + (picked === r.key ? ' is-on' : '')}
                  aria-pressed={picked === r.key} onClick={() => rate(r.key)}>{r.label}</button>
              ))}
            </div>
            {nextDue && <p className="recall-next">下次复习：{nextDue}</p>}
          </section>

          {next && (
            <div className="reader-next">
              <Link to={'/c/' + next.id}>下一章 →</Link>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
