import { useEffect, useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import TopBar from '../app/TopBar.tsx'
import blocks from '../data/blocks.json'
import { blockStats, getCard, lastChapter } from '../lib/study.ts'
import './reader.css'

export default function BlockPage() {
  const { blockId = '' } = useParams()
  const navigate = useNavigate()
  const block = blocks.find(b => b.id === blockId)
  const stats = useMemo(() => blockStats(blockId), [blockId])
  const learned = useMemo(() => new Set(block?.chapters.filter(c => getCard(c.id).reps > 0).map(c => c.id)), [block])
  const resume = useMemo(() => {
    const last = lastChapter()
    if (last && block?.chapters.some(c => c.id === last)) return last
    return block?.chapters.find(c => !learned.has(c.id))?.id ?? block?.chapters[0]?.id ?? null
  }, [block, learned])

  useEffect(() => {
    document.title = (block ? block.title + ' · ' : '') + 'ATE 复习台'
  }, [block])

  if (!block) {
    return (
      <div className="chapter-missing">
        <p>没有找到这一部分</p>
        <button type="button" className="pill-btn" onClick={() => navigate('/')}>回到书桌</button>
      </div>
    )
  }

  return (
    <div className="block-page">
      <TopBar blockId={block.id} title={block.title} percent={stats.percent} />
      <div className="block-wrap">
        <h1 className="block-title">{block.title}</h1>
        <p className="block-tagline">{block.tagline}</p>
        <div className="block-progress">
          <span>已完成 {stats.learned} / {stats.total}</span>
          {resume && <Link className="pill-btn" to={'/c/' + resume}>继续上次 ›</Link>}
        </div>
        <ul className="chapter-list">
          {block.chapters.map(c => (
            <li key={c.id}>
              <Link to={'/c/' + c.id} className="chapter-row">
                <span className="chapter-num">
                  {learned.has(c.id) && <i className="dot dot-on" aria-label="已学" />}{c.num}
                </span>
                <span className="chapter-text">
                  <span className="chapter-title">{c.title}</span>
                  <span className="chapter-question">{c.question}</span>
                </span>
                <span className="chapter-min">{c.minutes} 分钟</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
