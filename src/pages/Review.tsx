import Footer from '../components/Footer.tsx'
import { useEffect, useState } from 'react'
import { blocks } from '../lib/catalog.ts'
import { loadPool, poolSize, sample, type PoolQuestion } from '../lib/reviewData.ts'
import QuizSession from '../components/review/QuizSession.tsx'
import { Link, useSearchParams } from 'react-router-dom'
import ReviewTabs from '../components/review/ReviewTabs.tsx'
import ReviewQueue from '../components/review/ReviewQueue.tsx'
import { countActiveMistakes, dueItemCount, dueList } from '../lib/studyStore.ts'
import { useStudyVersion } from '../lib/useStudy.ts'
import './review.css'

export default function Review() {
  const [params, setParams] = useSearchParams()
  const version = useStudyVersion()
  const tab = params.get('tab') === 'quiz' ? 'quiz' : 'queue'
  const counts = [dueList().length, dueItemCount(), countActiveMistakes()]
  return (
    <main id="main" tabIndex={-1} className="page page-enter rv-page">
      <header>
        <p className="eyebrow">复习 · REVIEW</p>
        <h1>复习中心</h1>
        <p>到期队列一次刷完，模块小测练手，答错自动进错题本</p>
      </header>
      <ReviewTabs value={tab} onChange={next => {
        if (next !== tab) setParams(next === 'quiz' ? { tab: next } : {})
      }} />
      <dl className="rv-stats card">
        {['到期章卡', '到期术语卡', '未掌握错题'].map((label, i) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className={counts[i] ? 'num' : 'num rv-muted'}>{counts[i]}</dd>
          </div>
        ))}
      </dl>
      {tab === 'quiz' ? <QuizSetup />
        : <ReviewQueue version={version} />}
      <Footer />
    </main>
  )
}

const scopes = [
  { id: 'all', label: '全站' },
  ...blocks.map(b => ({ id: b.id, label: `B${b.num} ${b.title}` })),
]
const modes = [
  { id: 'practice', label: '练习', hint: '点选即判，答错进错题本' },
  { id: 'timed', label: '限时测 · 5 分钟', hint: '交卷后统一看解析' },
] as const

function QuizSetup() {
  const [scope, setScope] = useState(scopes[0])
  const [mode, setMode] = useState<'practice' | 'timed'>('practice')
  const [size, setSize] = useState<number | null>(null)
  const [questions, setQuestions] = useState<PoolQuestion[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let active = true
    poolSize(scope.id).then(n => { if (active) setSize(n) })
    return () => { active = false }
  }, [scope])

  async function start() {
    setLoading(true)
    const pool = await loadPool(scope.id)
    setSize(pool.length)
    setQuestions(sample(pool, 10))
    setLoading(false)
  }

  if (questions.length) return <QuizSession questions={questions} mode={mode} scopeLabel={scope.label}
    onExit={() => setQuestions([])}
    extraActions={<Link className="btn btn-secondary" to="/mistakes">查看错题本</Link>} />

  return <section data-quiz-setup className="card rv-panel rv-setup">
    <h2>出题范围</h2>
    <div className="rv-scopes" role="group" aria-label="出题范围">
      {scopes.map(s => <button key={s.id} title={s.label} disabled={loading} aria-pressed={scope === s}
        onClick={() => {
          if (scope !== s) { setSize(null); setScope(s) }
        }}>{s.label}</button>)}
    </div>
    <h2>小测模式</h2>
    <div className="rv-modes" role="radiogroup" aria-label="小测模式">
      {modes.map(m => <label key={m.id}>
        <input type="radio" name="quiz-mode" checked={mode === m.id} disabled={loading} onChange={() => setMode(m.id)} />
        <span><strong>{m.label}</strong><small>{m.hint}</small></span>
      </label>)}
    </div>
    <p>一次 <span className="num">10</span> 题 · 从所选范围随机抽题</p>
    <button className="btn btn-primary" disabled={loading || size === null} onClick={start}>
      {size === 0 ? '重新加载' : '开始小测'}
    </button>
    <small aria-live="polite">{size === null ? '正在统计题量…' : <>当前范围共 <span className="num">{size}</span> 题</>}</small>
  </section>
}
