import { useCallback } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import type { ShellData } from '../components/AppShell'
import Code from '../components/Code'
import Markdown from '../components/Markdown'
import { LoadContent, Missing } from '../components/StudyContent'
import { useDocumentTitle } from '../components/useDocumentTitle'
import { loadDistill, loadDistillIndex } from '../lib/data'
import { distillTitle, shortDuration } from '../lib/format'
import type { Distill, DistillSummary } from '../types'

const byDateAsc = (a: DistillSummary, b: DistillSummary) => (a.date + a.time).localeCompare(b.date + b.time)

export default function DistillDetail() {
  const id = useParams().id ?? ''
  // 先读索引确认 id 存在，避免对不存在的 id 发请求后只能显示"加载失败"。
  const load = useCallback(async () => {
    const index = await loadDistillIndex()
    const exists = index.some(d => d.id === id)
    return { index: [...index].sort(byDateAsc), distill: exists ? await loadDistill(id) : null }
  }, [id])
  return <LoadContent key={id} load={load}>{({ index, distill }) => distill
    ? <DistillView distill={distill} index={index}/> : <NotFoundDistill/>}</LoadContent>
}

function NotFoundDistill() {
  useDocumentTitle('找不到这篇精讲')
  return <Missing title="找不到这篇精讲"/>
}

function DistillView({ distill: d, index }: { distill: Distill; index: DistillSummary[] }) {
  const { stations } = useOutletContext<ShellData>()
  const title = distillTitle(d.title)
  useDocumentTitle(title)
  const at = index.findIndex(x => x.id === d.id)
  const prev = index[at - 1], next = index[at + 1]
  const related = d.relatedStationOrders.map(n => stations.find(s => s.order === n)).filter(s => s !== undefined)

  return <article className="study">
    <nav className="breadcrumb" aria-label="位置"><Link to="/distill">课堂精讲</Link><span aria-hidden="true">/</span><span>{d.id}</span></nav>
    <h1>{title}</h1>
    <div className="study-meta">
      <time dateTime={d.date}>{d.date} {d.time}</time>
      <span>{shortDuration(d.video.duration)}</span>
      {d.topics.map(t => <span key={t} className="status-pill">{t}</span>)}
    </div>

    <section className="study-section"><h2>导读</h2>
      <p className="station-headline">{d.plain.headline}</p>
      <p className="station-body">{d.plain.body}</p>
    </section>
    {d.analogy.text && <section className="study-section"><h2>打个比方</h2><blockquote className="analogy">{d.analogy.text}</blockquote></section>}

    {!!d.keyPoints.length && <section className="study-section"><h2>关键点</h2><ul className="point-list">{d.keyPoints.map((p, i) =>
      <li key={i}><div><h4>{p.title}</h4><p>{p.plain}</p>{p.detail && <details><summary>展开细节</summary><Markdown>{p.detail}</Markdown></details>}</div></li>)}
    </ul></section>}

    {!!d.pitfalls.length && <section className="study-section"><h2>踩坑</h2>
      <ul className="bullet-list">{d.pitfalls.map(p => <li key={p}>{p}</li>)}</ul></section>}

    {!!d.sections.length && <section className="study-section"><h2>课堂小节</h2>{d.sections.map((s, i) =>
      <section key={i} className="distill-section"><h3>{s.time && <span className="timestamp">{s.time}</span>}{s.heading}</h3><Markdown>{s.text}</Markdown></section>)}
    </section>}

    {!!d.codeSnippets.length && <section className="study-section"><h2>代码片段</h2>{d.codeSnippets.map((c, i) =>
      <div key={i} className="distill-code"><h3>{c.heading}</h3><Code code={c.code} language={c.lang || undefined}/></div>)}
    </section>}

    {!!related.length && <section className="study-section"><h2>关联站</h2><div className="study-meta">{related.map(s =>
      <Link key={s.id} to={'/station/' + s.order}>{s.id} · {s.title}</Link>)}</div></section>}

    <section className="study-section"><h2>全文</h2>
      <details><summary>展开完整精讲笔记</summary><Markdown>{d.fullMarkdown}</Markdown></details>
    </section>

    <nav className="study-nav">
      {prev ? <Link to={'/distill/' + prev.id}>上一篇 · {distillTitle(prev.title)}</Link> : <span/>}
      {next && <Link to={'/distill/' + next.id}>下一篇 · {distillTitle(next.title)}</Link>}
    </nav>
  </article>
}
