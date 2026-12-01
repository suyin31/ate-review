import { Link, useOutletContext } from 'react-router-dom'
import type { ShellData } from '../components/AppShell'
import { LoadContent } from '../components/StudyContent'
import { useDocumentTitle } from '../components/useDocumentTitle'
import { loadDistillIndex } from '../lib/data'
import { distillTitle, shortDuration } from '../lib/format'
import type { DistillSummary } from '../types'

export const byDateDesc = (a: DistillSummary, b: DistillSummary) => (b.date + b.time).localeCompare(a.date + a.time)

export default function Distill() {
  useDocumentTitle('课堂精讲')
  return <article className="study study-wide"><p className="location-label">课堂精讲</p><h1>课堂精讲</h1>
    <p className="station-body">课堂录像逐段整理成精讲：先一句话导读，再按时间戳分小节，最新的排在最前面。</p>
    <LoadContent load={loadDistillIndex}>{list => <DistillList list={list}/>}</LoadContent>
  </article>
}

function DistillList({ list }: { list: DistillSummary[] }) {
  const { stations } = useOutletContext<ShellData>()
  const sorted = [...list].sort(byDateDesc)
  return <>
    <p className="study-meta">共 {list.length} 篇 · {sorted.at(-1)?.date} 至 {sorted[0]?.date}</p>
    <ol className="study-list">{sorted.map(d => {
      const linked = d.relatedStationOrders.filter(n => stations.some(s => s.order === n)).length
      return <li key={d.id}>
        <p className="distill-date"><time dateTime={d.date}>{d.date}</time> {d.time} · {shortDuration(d.duration)}</p>
        <h2 className="card-title"><Link to={'/distill/' + d.id}>{distillTitle(d.title)}</Link></h2>
        <p>{d.headline}</p>
        <div className="study-meta">{d.topics.map(t => <span key={t} className="status-pill">{t}</span>)}
          <span>{d.keyPointCount} 个要点 · 关联 {linked} 站</span></div>
      </li>
    })}</ol>
  </>
}
