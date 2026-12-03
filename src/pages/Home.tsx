import { Link, useNavigate } from 'react-router-dom'
import {
  blocks, blockMinutes, blockTags, chapters, DEFAULT_CHAPTER, doneCount, findChapter, pad2,
  splitTitle, totalChapters, totalHours, type Block,
} from '../lib/catalog.ts'
import { blockStats, lastChapter } from '../lib/study.ts'
import { dueItemCount } from '../lib/quiz.ts'
import { useStudyVersion } from '../lib/useStudy.ts'
import { SearchIcon, usePanels } from '../components/Panels.tsx'
import './home.css'

const FEATURED = 'b2'
const PREVIEW = ['2.1', '2.6', '2.13']

function ModuleCard({ block }: { block: Block }) {
  const featured = block.id === FEATURED
  const { prefix, name } = splitTitle(block.title)
  const stats = blockStats(block.id)
  const tags = blockTags(block)
  const preview = featured ? PREVIEW.map(id => block.chapters.find(c => c.id === id)).filter(c => !!c) : []

  const info = (
    <>
      <div className="mod-top">
        <span className="mod-num num">{pad2(block.num)}</span>
        <span className="mod-rule" aria-hidden="true" />
        <span className="mod-tags">{tags.map(t => <span className="chip" key={t}>{t}</span>)}</span>
      </div>
      <h3 className="mod-title">
        {prefix && <span className="mod-prefix">{prefix}</span>}
        <span className="mod-name">{name}</span>
      </h3>
      <p className="mod-tagline">{block.tagline}</p>
      <div className="mod-foot">
        <div className="mod-meta">
          <span><span className="num">{block.chapters.length}</span> 章 · <span className="num">{blockMinutes(block)}</span> 分钟</span>
          <span className="num">{stats.percent}%</span>
        </div>
        <div className="bar"><span style={{ width: `${stats.percent}%` }} /></div>
      </div>
    </>
  )

  return (
    <article className={`card card-link mod ${featured ? 'mod-featured' : ''}`}>
      <Link to={`/block/${block.id}`} className="mod-cover" aria-label={`进入模块 ${block.title}`} />
      {featured ? (
        <>
          <div className="mod-info">{info}</div>
          <div className="mod-preview">
            <ul>
              {preview.map(c => (
                <li key={c.id}>
                  <Link to={`/c/${c.id}`} className="mod-ch">
                    <span className="num">{c.num}</span>
                    <span className="mod-ch-title">{c.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link to={`/block/${block.id}`} className="link-accent mod-enter">进入模块 →</Link>
          </div>
        </>
      ) : info}
    </article>
  )
}

export default function Home() {
  useStudyVersion()
  const { openSearch } = usePanels()
  const navigate = useNavigate()
  const lastId = lastChapter()
  const resume = findChapter(lastId ?? DEFAULT_CHAPTER) ?? findChapter(DEFAULT_CHAPTER) ?? chapters[0]
  const done = doneCount()
  const due = dueItemCount()
  const pct = totalChapters ? Math.round((100 * done) / totalChapters) : 0

  return (
    <main className="home page-enter">
      <section className="page hero">
        <div className="hero-copy">
          <p className="eyebrow">ATE · Automatic Test Equipment</p>
          <h1 className="hero-title">芯片测试，<br />从原理到量产。</h1>
          <p className="hero-sub">
            按芯片学原理，按通用测试项学方法，再落到每台机台的实现。
            <span className="num">{blocks.length}</span> 个模块 · <span className="num">{totalChapters}</span> 章 · 约 <span className="num">{totalHours}</span> 小时。
          </p>
          <button className="hero-search" onClick={openSearch}>
            <SearchIcon size={16} />
            <span>搜索章节、测试项或函数</span>
            <kbd>⌘K</kbd>
          </button>
          <div className="hero-actions">
            <button className="btn btn-primary" onClick={() => navigate(`/c/${resume.id}`)}>继续学习</button>
            <Link to="/chapters" className="btn btn-secondary">浏览全部</Link>
          </div>
        </div>

        <Link to={`/c/${resume.id}`} className="resume card-link">
          <div className="resume-top">
            <span className="eyebrow">Continue / 继续学习</span>
            <span className="resume-bar bar" aria-label={`总进度 ${pct}%`}><span style={{ width: `${pct}%` }} /></span>
          </div>
          <p className="resume-num num">{resume.num}</p>
          <h2 className="resume-title">{resume.title}</h2>
          <p className="resume-q">{resume.question}</p>
          <div className="resume-foot">
            <span className="link-accent">继续 →</span>
            <span className="resume-done num">已完成 {done} / {totalChapters}</span>
          </div>
          {due > 0 && <p className="resume-due">今日待复习 <span className="num">{due}</span> 张闪卡</p>}
        </Link>
      </section>

      <section className="page modules" id="modules">
        <header className="sec-head">
          <div>
            <p className="eyebrow">Modules 01–{pad2(blocks.length)}</p>
            <h2 className="sec-title">
              {blocks.length === 5 ? '五个模块，一条学习路径' : <><span className="num">{blocks.length}</span> 个模块，一条学习路径</>}
            </h2>
          </div>
          <Link to="/chapters" className="link-accent sec-link">查看全部章节 →</Link>
        </header>

        <div className="bento">
          {blocks.map(b => <ModuleCard key={b.id} block={b} />)}
        </div>
      </section>

      <footer className="page home-foot">ATE Lab · 学习进度保存在本机</footer>
    </main>
  )
}
