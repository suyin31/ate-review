import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useCatalog } from '../AppShell'
import ChapterNav, { chapterLabel } from '../components/ChapterNav'
import PageTurn, { turnSeenKey } from '../components/PageTurn'
import { description, reviewed } from '../lib/data'
export default function Block() {
  const { blockId } = useParams()
  const { blocks, modules } = useCatalog()
  const block = blocks.find(b => b.id === blockId)
  const location = useLocation()
  const fromHome = (location.state as { fromHome?: boolean } | null)?.fromHome === true
  const [turnFor, setTurnFor] = useState(() => fromHome && blockId && !sessionStorage.getItem(turnSeenKey(blockId)) ? blockId : null)
  const onTurnDone = () => { if (turnFor) sessionStorage.setItem(turnSeenKey(turnFor), '1'); setTurnFor(null) }
  if (!block) return <p>未找到学习块。<Link to="/">返回首页</Link></p>
  const entries = modules.filter(m => m.blockId === blockId)
  const chapter = chapterLabel(block.order)
  const minutes = entries.reduce((s, m) => s + (m.minutes || 0), 0)
  const done = entries.filter(m => reviewed(m.id)).length
  return <>{turnFor === block.id && <PageTurn label={block.title} sub={description(block)} onDone={onTurnDone} />}
    <ChapterNav crumb={chapter + ' · ' + block.title} />
    <div className="ap-wrap">
      <header className="ap-head"><p className="ap-eyebrow">{chapter}</p><h1>{block.title}</h1>
        <p className="ap-lede">{description(block)}</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 0 40px' }}>
          <p className="ap-meta" style={{ margin: 0 }}>{entries.length} 节 · 约 {minutes} 分钟{done ? ` · 已复习 ${done} 节` : ''}</p>
          {done > 0 && <div role="progressbar" aria-label="本章复习进度" aria-valuemin={0} aria-valuemax={entries.length} aria-valuenow={done}
            style={{ flex: '0 0 120px', height: 2, borderRadius: 1, overflow: 'hidden', background: 'var(--bg-2, #f5f5f7)' }}>
            <span style={{ display: 'block', height: '100%', background: 'var(--primary, #0071e3)', width: entries.length ? (done / entries.length) * 100 + '%' : 0 }} /></div>}
        </div></header>
      <ol className="ap-list">{entries.map((m, i) => <li key={m.id}><Link className="ap-row" to={'/modules/' + m.id}>
        <span className="ap-num">{block.order}.{i + 1}</span>
        <span className="ap-txt"><strong>{m.title}</strong><small>{m.question}</small></span>
        <span className="ap-chev" aria-hidden>›</span></Link></li>)}</ol>
    </div></>
}
