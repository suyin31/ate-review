import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { findChapter } from '../../lib/catalog.ts'
import CheckRing from './CheckRing.tsx'
import { agoText, dueQueue, loadChapterSummary, nextDueText } from '../../lib/reviewData.ts'
import { chapterCardList, nextDueAt, review, reviewCard } from '../../lib/studyStore.ts'
import { notifyStudyChange } from '../../lib/useStudy.ts'

type Queue = Awaited<ReturnType<typeof dueQueue>>
type Item = Queue['chapters'][number] | Queue['terms'][number]
type Summary = Awaited<ReturnType<typeof loadChapterSummary>>
const grades = ['again', 'hard', 'good'] as const
const labels = ['忘了', '模糊', '记得']
const quizLink = <Link className="btn btn-secondary" to="/review?tab=quiz">去练一组小测</Link>

function schedule(prefix: string, iso: string | null) {
  if (iso && Date.parse(iso) <= Date.now()) return `${prefix} ${agoText(iso)}到期`
  return iso ? `${prefix} ${nextDueText(iso)}后到期` : nextDueText(null)
}

function QueueCard({ version, restore, start }: {
  version: number; restore: boolean; start: (items: Item[]) => void
}) {
  const [queue, setQueue] = useState<Queue>()
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let active = true
    dueQueue().then(data => { if (active) setQueue(data) })
    return () => { active = false }
  }, [version])
  useEffect(() => {
    if (restore) button.current?.focus()
  }, [restore, !!queue])

  if (!queue) return <p role="status">正在加载队列…</p>
  const { chapters, terms } = queue
  const total = chapters.length + terms.length
  const next = nextDueAt()
  const nextIsChapter = next && chapterCardList().some(c => c.due === next)
  return (
    <section className="card rv-panel" data-review-queue="">
      <p className="eyebrow">今日队列</p>
      {total ? <>
        <h2>{total} 张待复习</h2>
        <p>章卡 {chapters.length} 张 · 术语卡 {terms.length} 张 · 按到期先后排列</p>
        <button ref={button} className="btn btn-primary" onClick={() =>
          start([...chapters, ...terms].sort((a, b) => a.due.localeCompare(b.due)))
        }>开始今日队列</button>
        <ul data-review-preview="" aria-label="到期清单">
          {chapters.slice(0, 5).map(({ chapterId, due }) => {
            const info = findChapter(chapterId)
            return <li key={chapterId}>
              <span className="num rv-muted">{info?.num ?? chapterId}</span>
              <span className="rv-title" title={info?.title}>{info?.title}</span>
              <span className="rv-due-label num">{agoText(due)}到期</span>
            </li>
          })}
          {chapters.length > 5 && <li className="rv-muted">还有 {chapters.length - 5} 张章卡</li>}
          {!!terms.length && <li className="rv-muted rv-term-count">另有 {terms.length} 张术语卡，进队列后逐张翻面</li>}
        </ul>
      </> : next ? <>
        <h2>今日已清空</h2>
        <p>{schedule(nextIsChapter ? '下一张章卡' : '下一张术语卡', next)}</p>
        {quizLink}
      </> : <>
        <h2>还没有复习记录</h2>
        <p>学完一章的闪卡与自评后会排进这里</p>
        <Link className="btn btn-secondary" to="/chapters">浏览全部章节</Link>
      </>}
    </section>
  )
}

export default function ReviewQueue({ version }: { version: number }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [total, setTotal] = useState(0)
  const [chapters, setChapters] = useState(0)
  const [skipped, setSkipped] = useState(new Set<Item>())
  const [back, setBack] = useState(false)
  const [summary, setSummary] = useState<Summary>()
  const [result, setResult] = useState('')
  const region = useRef<HTMLElement>(null)
  const current = items?.[0]
  const cleared = total - (items?.length ?? 0)
  const term = current && 'cardId' in current ? current : null
  const chapter = findChapter(current?.chapterId)
  const done = items && items.every(item => skipped.has(item))

  useEffect(() => {
    region.current?.focus({ preventScroll: true })
  }, [items])

  useEffect(() => {
    if (!current || term || !back) return
    let active = true
    loadChapterSummary(current.chapterId).then(data => { if (active) setSummary(data) })
    return () => { active = false }
  }, [current, term, back])

  function exit() {
    setItems(null)
    setBack(false)
    setSummary(undefined)
    setResult('')
  }

  function advance(score?: number) {
    if (!items || !current) return
    const rest = items.slice(1)
    const pending = new Set(skipped)
    const id = current.chapterId
    if (score === undefined) {
      pending.add(current)
      // 插到同类最后一张之后，没有同类时让其他卡先出。
      const last = rest.findLastIndex(item => ('cardId' in item) === !!term)
      rest.splice(last < 0 ? rest.length : last + 1, 0, current)
      // 同类全跳过后，先展示另一类尚未看过的卡，避免循环。
      if (rest[0] && pending.has(rest[0])) {
        const unseen = rest.findIndex(item => !pending.has(item))
        if (unseen > 0) rest.push(...rest.splice(0, unseen))
      }
      setResult(`${id} 已跳过`)
    } else {
      if (!back || (!term && !summary) || score < 0 || score > (term ? 1 : 2)) return
      pending.delete(current)
      if (term) reviewCard(id, term.cardId, score === 1)
      else {
        review(id, grades[score])
        setChapters(chapters + 1)
      }
      setResult(`${term?.term ?? id} 已评为${term ? (score ? '认识' : '不认识') : labels[score]}`)
      notifyStudyChange()
    }
    setSkipped(pending)
    setItems(rest)
    setBack(false)
    setSummary(undefined)
  }

  useEffect(() => {
    if (!current || done) return
    function keydown(e: KeyboardEvent) {
      const target = e.target
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
        !(target instanceof HTMLElement) || target.isContentEditable ||
        target.closest('input,textarea,select,[role="dialog"],[role="textbox"]')) return
      if (e.key === 'Escape') exit()
      else if (/^[123]$/.test(e.key) && back) advance(Number(e.key) - 1)
      else if ((e.key === ' ' || e.key === 'Enter') && !target.closest('button,a')) setBack(true)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  })

  if (!items) return <QueueCard version={version} restore={total > 0} start={cards => {
    setItems(cards)
    setTotal(cards.length)
    setChapters(0)
    setSkipped(new Set())
  }} />

  return <>
    <span className="sr-only" aria-live="polite">{result}</span>
    {done || !current ? (
      <section className="card rv-panel" data-review-done="" ref={region} tabIndex={-1}>
        <CheckRing />
        <h2>本轮清空</h2>
        <dl className="rv-stats">
          <div><dt>章卡</dt><dd className="num">{chapters}</dd></div>
          <div><dt>术语卡</dt><dd className="num">{cleared - chapters}</dd></div>
          <div><dt>跳过</dt><dd className="num">{skipped.size}</dd></div>
        </dl>
        <p>{schedule('下一张', nextDueAt())}</p>
        <div className="rv-actions">
          <button className="btn btn-primary" onClick={exit}>返回队列</button>
          {quizLink}
        </div>
      </section>
    ) : (
      <section role="region" aria-label="复习队列" data-review-session="" ref={region} tabIndex={-1}>
        <div className="rv-progress">
          <span className="num" aria-live="polite">已清 {cleared} / {total}</span>
          <div className="bar"><span style={{ width: `${100 * cleared / total}%` }} /></div>
          <button className="btn-text" onClick={exit}>结束</button>
        </div>
        <article className="card rv-panel" data-chapter-id={current.chapterId}
          key={JSON.stringify([current.chapterId, term?.cardId, back])}>
          <div className="rv-card-meta">
            <span className="chip">{term ? '术语卡' : '章卡'} · {chapter?.num ?? current.chapterId}</span>
            <span className="rv-due-label num">{agoText(current.due)}到期</span>
          </div>
          <div className="rv-body">
            {!back && term ? (
              <button className="rv-term" onClick={() => setBack(true)}>
                <strong className={/^[\x00-\x7F]+$/.test(term.term) ? 'mono' : ''}>{term.term}</strong>
                <small>点一下翻面</small>
              </button>
            ) : <>
              <h2>{term?.term ?? chapter?.title}</h2>
              {!back ? <>
                <p>{chapter?.question}</p>
                <button className="btn btn-primary" onClick={() => setBack(true)}>显示答案</button>
              </> : term ? <p>{term.def}</p> : !summary ? <p role="status">正在取章节结论…</p> : <>
                <p>{summary.conclusion || '暂无章节结论'}</p>
                <div className="rv-actions">{summary.keywords.slice(0, 3).map(word =>
                  <span className="chip" key={word}>{word}</span>)}</div>
              </>}
            </>}
          </div>
          {back && (term || summary) && (
            <div className="rv-grades">
              {(term ? ['不认识', '认识'] : labels).map((label, i) =>
                <button className="btn btn-secondary" key={label} onClick={() => advance(i)}>
                  {label}<kbd>{i + 1}</kbd>
                </button>)}
            </div>
          )}
          <footer className="rv-footer">
            <button className="btn-text" onClick={() => advance()}>跳过</button>
            <Link className="btn-text" to={`/c/${current.chapterId}`}>回到本章</Link>
          </footer>
        </article>
      </section>
    )}
  </>
}
