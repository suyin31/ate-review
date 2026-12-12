import Footer from '../components/Footer.tsx'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useBrand } from '../config/brand.ts'
import {
  blocks, blockMinutes, blockTags, chapters, totalMinutes, findChapter, pad2,
  splitTitle, totalChapters, totalHours, type Block,
} from '../lib/catalog.ts'
import { blockStats, dueList, lastChapter, loadAll } from '../lib/study.ts'
import { dueItemCount, countActiveMistakes } from '../lib/studyStore.ts'
import { useStudyVersion } from '../lib/useStudy.ts'
import LearningLoop from '../components/home/LearningLoop.tsx'
import './home.css'

const labCount = new Set(chapters.map(c => c.lab).filter(Boolean)).size

// 只统计文件名，不把图解内容打进首页。
const figureCount = Object.keys(import.meta.glob('../data/figures/*.json')).length

function PathRow({ block }: { block: Block }) {
  const { prefix, name } = splitTitle(block.title)
  const { learned, total, percent } = blockStats(block.id)
  const status = !learned ? '未开始' : learned === total ? '已完成' : '进行中'

  return (
    <li className="path-row">
      <Link className="path-cover" to={`/block/${block.id}`}
        aria-label={`进入模块 ${block.title}，${status}${percent ? `，${percent}%` : ''}`} />
      <span className="path-number num">{pad2(block.num)}</span>
      <div className="path-info">
        <h3>{prefix && <small>{prefix}</small>}{name}</h3>
        <p>{block.tagline}</p>
        <div className="path-tags">
          {blockTags(block).map(tag => <span className="chip" key={tag}>{tag}</span>)}
        </div>
      </div>
      <div className="path-progress">
        <span className="path-time">{total} 章 · {blockMinutes(block)} 分钟</span>
        <div className="path-meter">
          {percent > 0 ? (
            <>
              <div className="bar"><span style={{ width: `${percent}%` }} /></div>
              <span className="num">{percent}%</span>
            </>
          ) : <span className="path-empty" aria-hidden="true" />}
        </div>
        <span className={`path-state${learned ? ' started' : ''}`}>{status}</span>
      </div>
      <span className="path-enter" aria-hidden="true">进入 →</span>
    </li>
  )
}

export default function Home() {
  useStudyVersion()
  const brand = useBrand()
  const path = useRef<HTMLElement>(null)
  const mistakes = countActiveMistakes()
  const [, refresh] = useState(0)
  useEffect(() => {
    const update = () => refresh(v => v + 1)
    window.addEventListener('focus', update)
    const timer = window.setInterval(update, 60000)
    return () => {
      window.removeEventListener('focus', update)
      window.clearInterval(timer)
    }
  }, [])

  const last = findChapter(lastChapter() ?? undefined)
  const due = dueList()
  const cards = dueItemCount()
  const count = cards + due.length
  const learned = loadAll()
  const complete = learned.length === totalChapters
  const fresh = !count && !last && !learned.length
  const first = chapters[0]
  const reviewLabel = '开始今日复习'
  const primary = 'btn btn-primary'

  function action() {
    if (count) return <Link className={primary} to="/review">{reviewLabel}</Link>
    if (fresh) return <Link className={primary} to={`/c/${first.id}`}>从第一课开始</Link>
    if (complete) return (
      <button className={primary} onClick={() => {
        path.current?.focus({ preventScroll: true })
        path.current?.scrollIntoView()
      }}>任选模块练习</button>
    )
    if (last) return <Link className={primary} to={`/c/${last.id}`}>继续 {last.num} {last.title}</Link>
    return <Link className={primary} to={`/c/${first.id}`}>从 {first.num} 开始</Link>
  }

  return (
    <main id="main" tabIndex={-1} className="home page page-enter">
      <section className="home-hero">
        <div className="home-copy">
          <p className="eyebrow">{brand.institution} · {brand.cohort}</p>
          <h1>{brand.course}</h1>
          <p className="home-intro">从芯片原理学到机台测试：{blocks.length} 模块 {totalChapters} 章，逐章带交互电路、自测与闪卡</p>
          <div className="home-actions">
            {!fresh && !count && action()}
            <Link className="link-accent" to="/chapters">浏览全部章节 →</Link>
          </div>
          <p className="home-facts">
            <span>{totalChapters} 章</span> · <span>约 {Math.round(totalMinutes / 60)} 小时</span> · <span>{figureCount} 张工程图解</span> · <span>{labCount} 张交互电路</span>
          </p>
        </div>
        <div className="home-tasks">
          <section className="card home-today" aria-label="今日复习">
            <h2>{fresh ? '今天还没开始' : count ? `${count} 张待复习` : '今日已清空'}</h2>
            <p>{fresh ? "学完一章就会排进 FSRS 复习队列" : `到期术语卡 ${cards} 张 · 到期章卡 ${due.length} 张`}</p>
            <small>{mistakes ? <Link className="link-accent" to="/mistakes">错题本 {mistakes} 题</Link> : '错题本暂无'}</small>
            <small>FSRS 间隔复习 · 进度只存在本机</small>
            {(fresh || count > 0) && action()}
          </section>
          <LearningLoop />
          {last && (
            <Link className="card card-link home-resume" to={`/c/${last.id}`}>
              <span>继续上次 →</span>
              <h2><span className="num">{last.num}</span> {last.title}</h2>
              <p>{last.question}</p>
            </Link>
          )}
        </div>
      </section>

      <section className="home-path" ref={path} tabIndex={-1} aria-labelledby="path-title">
        <header>
          <h2 id="path-title">学习路径</h2>
          <Link className="link-accent" to="/chapters">全部章节 →</Link>
        </header>
        <ol className="card">{blocks.map(b => <PathRow key={b.id} block={b} />)}</ol>
      </section>

      <section className="home-data" aria-label="课程数据">
        <span><b className="num">{blocks.length}</b> 模块</span>
        <span><b className="num">{totalChapters}</b> 章</span>
        <span>
          <b className="num">{totalHours}</b> 小时
          <small>≈ {Math.round(totalMinutes / 60)} 小时可读完（各章分钟数之和）</small>
        </span>
        <span><b className="num">{figureCount}</b> 张工程图解</span>
        <Link className="link-accent" to="/labs"><b className="num">{labCount}</b> 张交互电路 →</Link>
      </section>
      <Footer />
    </main>
  )
}
