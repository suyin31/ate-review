import CheckRing from '../components/review/CheckRing.tsx'
import Footer from '../components/Footer.tsx'
import { useEffect, useId, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ReviewTabs from '../components/review/ReviewTabs.tsx'
import QuizSession from '../components/review/QuizSession.tsx'
import { blocks, findChapter } from '../lib/catalog.ts'
import type { QuizData } from '../lib/quiz.ts'
import { loadPoolChapter, type PoolQuestion } from '../lib/reviewData.ts'
import { listMistakes, recordAnswer, setMastered, type Mistake } from '../lib/studyStore.ts'
import { notifyStudyChange, useStudyVersion } from '../lib/useStudy.ts'
import './review.css'

const states = ['未掌握', '已掌握', '全部'] as const
const scopes = [0, ...blocks.map(b => b.num)]
const keyOf = (m: Mistake) => m.chapterId + '/' + m.qid

function useQuizzes(ids: string[]) {
  const [data, setData] = useState(new Map<string, QuizData | null>())
  const chapters = JSON.stringify(ids)
  useEffect(() => {
    let active = true
    for (const id of JSON.parse(chapters) as string[]) {
      loadPoolChapter(id).then(quiz => {
        if (active) setData(prev => new Map(prev).set(id, quiz))
      })
    }
    return () => { active = false }
  }, [chapters])
  return data
}

export default function Mistakes() {
  const navigate = useNavigate()
  const version = useStudyVersion()
  const records = useMemo(() => listMistakes(), [version])
  const [scope, setScope] = useState(0)
  const [status, setStatus] = useState<typeof states[number]>('未掌握')
  const [round, setRound] = useState<PoolQuestion[]>([])
  const [success, setSuccess] = useState('')
  useEffect(() => {
    if (!success) return
    const timer = setTimeout(() => setSuccess(''), 1600)
    return () => clearTimeout(timer)
  }, [success])

  const active = records.filter(m => !m.mastered).length
  const stats = [active, records.length - active, new Set(records.map(m => m.chapterId)).size]
  const entries = records.map(m => ({ m, chapter: findChapter(m.chapterId) }))
  const scoped = entries.filter(e => !scope || e.chapter?.blockNum === scope)
  const visible = scoped.filter(({ m }) => status === '全部' || m.mastered === (status === '已掌握'))
  const quizzes = useQuizzes([...new Set(visible.map(e => e.m.chapterId))].sort())
  const rows = visible.map(({ m, chapter }) => {
    const questions = quizzes.get(m.chapterId)?.questions
    const index = questions?.findIndex(q => q.id === m.qid) ?? -1
    const item = questions?.[index]
    const num = chapter?.num ?? m.chapterId
    const q = item && { ...item, chapterId: m.chapterId, chapterNum: num }
    return { m, q, index, block: chapter?.blockNum, num }
  })
  const pending = rows.filter(r => !r.m.mastered)
  const pool = pending.flatMap(r => r.q ? [r.q] : [])
  const loading = rows.some(r => !quizzes.has(r.m.chapterId))

  return <main id="main" tabIndex={-1} className="page page-enter rv-page">
    <header>
      <p className="eyebrow">复习 · MISTAKES</p>
      <h1>错题本</h1>
      <p>答错的题自动收在这里，弄懂一道就少一道</p>
    </header>
    <ReviewTabs value="queue" onChange={tab => navigate(tab === 'quiz' ? '/review?tab=quiz' : '/review')} />
    <dl className="rv-stats card">
      {['未掌握', '已掌握', '涉及'].map((label, i) => <div key={label}>
        <dt>{label}</dt><dd className="num">{stats[i]} <small>{i === 2 ? '章' : '题'}</small></dd>
      </div>)}
    </dl>
    {round.length ? <QuizSession questions={round} mode="practice" scopeLabel="错题重刷"
      exitLabel="返回错题本" onExit={() => setRound([])} />
    : !records.length ? <section className="card rv-panel" data-mistake-empty>
      <CheckRing />
      <h2>错题本还是空的</h2>
      <p>做小测或章末自测时答错的题会自动收进来</p>
      <Link className="btn btn-primary" to="/review?tab=quiz">去练一组小测</Link>
    </section> : <>
      <div data-mistake-filters className="rv-filters">
        <div className="rv-scopes" role="group" aria-label="错题范围">
          {scopes.map(n => {
            const count = n ? entries.filter(e => e.chapter?.blockNum === n).length : entries.length
            return <button key={n} aria-pressed={scope === n} className={!count ? 'rv-muted' : ''}
              onClick={() => { setScope(n); setSuccess('') }}>
              {n ? 'B' + n : '全部'} <span className="num">{count}</span>
            </button>
          })}
        </div>
        <div className="rv-tabs" role="group" aria-label="掌握状态">
          {states.map(s => <button key={s} aria-pressed={s === status}
            onClick={() => { setStatus(s); setSuccess('') }}>{s}</button>)}
        </div>
        <button className="btn btn-primary" disabled={loading || !pool.length}
          onClick={() => { setSuccess(''); setRound(pool) }}>重刷全部 {pending.length} 题</button>
      </div>
      {loading && <p role="status">正在加载错题…</p>}
      {!loading && pending.length > pool.length && <p className="rv-muted">重刷将跳过缺失的 {pending.length - pool.length} 题</p>}
      <div role="status" className="rv-success">{success && status === '未掌握' && '已掌握 ✓'}</div>
      {!rows.length ? <p className="rv-muted rv-no-results">这个范围没有错题</p> :
        <ol data-mistake-list className="card rv-list">
          {rows.map(({ m, q, index, block, num }) => <li key={keyOf(m)} data-mistake-row
            data-chapter-id={m.chapterId} className={m.mastered ? 'rv-mastered' : ''}>
            {q ? <MistakeRow m={m} q={q} position={index + 1} block={block}
              onCorrect={() => setSuccess(keyOf(m))} /> :
              quizzes.has(m.chapterId) && <span>{num} · 题目数据缺失</span>}
          </li>)}
        </ol>}
    </>}
    <Footer />
  </main>
}

function MistakeRow({ m, q, position, block, onCorrect }: {
  m: Mistake; q: PoolQuestion; position: number; block?: number; onCorrect: () => void
}) {
  const panel = useId()
  const [view, setView] = useState<'closed' | 'open' | 'practice' | 'wrong'>('closed')
  const practice = view === 'practice'
  const anchor = q.anchor?.replace(/^##\s+/, '').trim()
  const url = '/c/' + m.chapterId + (anchor ? '?sec=' + encodeURIComponent(anchor) : '')
  const date = new Date(m.at).toLocaleDateString('sv-SE').slice(5)

  function choose(i: number) {
    recordAnswer(m.chapterId, m.qid, i, q.answer)
    if (i === q.answer) {
      setView('closed')
      onCorrect()
    } else setView('wrong')
    notifyStudyChange()
  }

  return <>
    <div>
      {!practice && <div className="rv-meta num">
        <span>B{block} · {q.chapterNum}</span> · <span>第 {position} 题</span>
        · <span className={m.wrong >= 2 ? 'rv-warn' : undefined}>错 {m.wrong} 次</span> · <span>最近 {date}</span>
      </div>}
      <h2 className={view === 'closed' ? 'rv-clamp' : ''}>{q.stem}</h2>
    </div>
    {!practice && <div className="rv-row-actions">
      {m.mastered && <strong role="status">已掌握 ✓</strong>}
      <button className="btn-text" aria-controls={panel} aria-expanded={view !== 'closed'}
        onClick={() => setView(view === 'closed' ? 'open' : 'closed')}>{view === 'closed' ? '看解析' : '收起解析'}</button>
      {m.mastered ? <button className="btn-text" onClick={() => {
        setMastered(m.chapterId, m.qid, false)
        notifyStudyChange()
      }}>撤销</button> : <button className="btn-text" onClick={() => setView('practice')}>
        {view === 'wrong' ? '再来一次' : '重刷'}
      </button>}
    </div>}
    <div id={panel} hidden={view === 'closed'} className="rv-explanation">
      {view !== 'closed' && q.options.map((option, i) => {
        const content = <><span className="num">{'ABCD'[i]}</span><span>{option}</span></>
        if (practice) return <button key={i} autoFocus={i === 0} className="rv-option" aria-disabled="false"
          onClick={() => choose(i)}>{content}</button>
        const answer = i === q.answer
        const bad = !answer && i === m.picked
        return <div key={i} className={'rv-option' + (answer ? ' is-answer' : bad ? ' is-bad' : '')}>
          {content}{answer ? '✓' : bad ? '✗' : ''}
        </div>
      })}
      <div aria-live="polite">{view === 'wrong' && <strong>✗ 答错了</strong>}</div>
      {!practice && view !== 'closed' && <div className="rv-why">
        <span className="micro">解析</span>
        <p>{q.why}</p>
        <Link to={url}>回到原文 · {q.chapterNum}{anchor && ' ' + anchor}</Link>
      </div>}
    </div>
  </>
}
