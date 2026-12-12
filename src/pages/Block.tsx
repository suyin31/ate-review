import { Link, useParams } from 'react-router-dom'
import { blockMinutes, doneCount, findBlock, isDone, pad2 } from '../lib/catalog.ts'
import { useStudyVersion } from '../lib/useStudy.ts'
import './pages.css'

export default function Block() {
  useStudyVersion()
  const { blockId } = useParams()
  const block = findBlock(blockId)

  if (!block) {
    return (
      <main id="main" tabIndex={-1} className="page page-enter sub-page">
        <p className="eyebrow">Module</p>
        <h1 className="sub-title">未找到模块</h1>
        <p className="sub-desc"><Link to="/" className="link-accent">← 返回首页</Link></p>
      </main>
    )
  }

  const ids = block.chapters.map(c => c.id)
  const done = doneCount(ids)
  const pct = ids.length ? Math.round((100 * done) / ids.length) : 0

  return (
    <main id="main" tabIndex={-1} className="page page-enter sub-page">
      <p className="eyebrow">Module {pad2(block.num)}</p>
      <h1 className="sub-title">{block.title}</h1>
      {block.tagline && <p className="sub-desc">{block.tagline}</p>}
      <div className="blk-meta">
        <span><span className="num">{block.chapters.length}</span> 章 · <span className="num">{blockMinutes(block)}</span> 分钟 · 已完成 <span className="num">{done}</span></span>
        <span className="num">{pct}%</span>
      </div>
      <div className="bar blk-bar"><span style={{ width: `${pct}%` }} /></div>

      <ol className="blk-list">
        {block.chapters.map(c => {
          const ok = isDone(c.id)
          return (
            <li key={c.id}>
              <Link to={`/c/${c.id}`} className="card card-link blk-ch">
                <span className="blk-num num">{c.num}</span>
                <span className="blk-body">
                  <span className="blk-title">{c.title}</span>
                  {c.question && <span className="blk-q">{c.question}</span>}
                </span>
                <span className="blk-side">
                  <span className="blk-min"><span className="num">{c.minutes}</span> 分钟</span>
                  <span className={'blk-state' + (ok ? ' is-done' : '')}>{ok ? '已完成' : '未学'}</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ol>
    </main>
  )
}
