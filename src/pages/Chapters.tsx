import { Link } from 'react-router-dom'
import {
  blocks, blockMinutes, chapters, doneCount, isDone, pad2, totalChapters, totalHours,
} from '../lib/catalog.ts'
import { useStudyVersion } from '../lib/useStudy.ts'
import './pages.css'
import './chapters.css'

export default function Chapters() {
  useStudyVersion()
  const totalDone = doneCount(chapters.map(c => c.id))
  const totalPct = totalChapters ? Math.round((100 * totalDone) / totalChapters) : 0

  return (
    <main id="main" tabIndex={-1} className="page page-enter sub-page chapters-page">
      <p className="eyebrow">All chapters · {pad2(totalChapters)}</p>
      <h1 className="sub-title">全部章节：{blocks.length} 个模块，{totalChapters} 章</h1>
      <p className="sub-desc">
        按模块和章号排开的完整目录，约 <span className="num">{totalHours}</span> 小时。
        进度保存在本机，点任意一章直接进正文。
      </p>
      <div className="chx-total">
        <span className="chx-total-k">总进度</span>
        <div className="bar chx-total-bar"><span style={{ width: `${totalPct}%` }} /></div>
        <span className="chx-total-v num">{totalDone} / {totalChapters}</span>
      </div>

      {/* HashRouter 下不能用 #锚点（会改掉路由），用按钮直接滚到模块 */}
      <nav className="chx-jump" aria-label="模块跳转">
        {blocks.map(b => (
          <button key={b.id} type="button" className="chx-jump-item"
            onClick={() => document.getElementById(`blk-${b.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            <span className="num">{pad2(b.num)}</span>
            <span>{b.title.replace(/^芯片\s*\d+：/, '')}</span>
          </button>
        ))}
      </nav>

      {blocks.map(b => {
        const ids = b.chapters.map(c => c.id)
        const done = doneCount(ids)
        const pct = ids.length ? Math.round((100 * done) / ids.length) : 0
        return (
          <section key={b.id} className="chx-block" id={`blk-${b.id}`}>
            <header className="chx-head">
              <div className="chx-head-l">
                <p className="eyebrow">Module {pad2(b.num)}</p>
                <h2 className="chx-title"><Link to={`/block/${b.id}`}>{b.title}</Link></h2>
                {b.tagline && <p className="chx-tagline">{b.tagline}</p>}
              </div>
              <div className="chx-head-r">
                <span className="num">{b.chapters.length} 章 · {blockMinutes(b)} 分钟</span>
                <span className="num chx-pct">{pct}%</span>
              </div>
            </header>

            <ol className="chx-list">
              {b.chapters.map(c => {
                const ok = isDone(c.id)
                return (
                  <li key={c.id}>
                    <Link to={`/c/${c.id}`} className="chx-row">
                      <span className="chx-num num">{c.num}</span>
                      <span className="chx-body">
                        <span className="chx-row-title">{c.title}</span>
                        {c.question && <span className="chx-q">{c.question}</span>}
                      </span>
                      <span className="chx-meta">
                        {c.lab && <span className="chip chx-lab">实验</span>}
                        <span className="num chx-min">{c.minutes}′</span>
                        <span className={'chx-state' + (ok ? ' is-done' : '')}>{ok ? '已完成' : '未学'}</span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}
    </main>
  )
}
