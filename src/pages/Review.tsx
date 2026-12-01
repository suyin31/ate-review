import { useRef, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import type { ShellData } from '../components/AppShell'
import EmptyState from '../components/EmptyState'
import Markdown from '../components/Markdown'
import ProgressBar from '../components/ProgressBar'
import QuizCard, { isCorrect } from '../components/QuizCard'
import SectionHeading from '../components/SectionHeading'
import { LoadContent } from '../components/StudyContent'
import { useDocumentTitle } from '../components/useDocumentTitle'
import { loadQuizBank } from '../lib/data'
import { getTodayPlan, nextStation, weakDimensions } from '../lib/fsrs'
import { formatDate, formatPercent } from '../lib/format'
import { PROGRESS_CHANGE, PROGRESS_KEY } from '../lib/storage'
import type { Progress } from '../lib/storage'
import { useProgress } from '../lib/useProgress'
import type { BankItem, StationSummary } from '../types'

const reasons = { due: '已到复习时间', weak: '巩固薄弱维度', new: '还没开始的新站' }
const masteryScore = { new: 0, learning: 0.5, mastered: 1 }

// 维度内按"正确率 × 0.5 + 掌握状态 × 0.3"给站打分，挑分最低且未掌握的 3 站。
function weakestStations(orders: number[], stations: StationSummary[], p: Progress) {
  return stations.filter(s => orders.includes(s.order) && p.stations[s.id]?.state !== 'mastered').map(s => {
    const attempts = Object.entries(p.quiz).filter(([k]) => k.startsWith(s.id + ':')).flatMap(([, q]) => q.attempts)
    const accuracy = attempts.length ? attempts.filter(a => a.correct).length / attempts.length : 0
    return { s, score: accuracy * 0.5 + masteryScore[p.stations[s.id]?.state ?? 'new'] * 0.3 }
  }).sort((a, b) => a.score - b.score || a.s.order - b.s.order).slice(0, 3).map(x => x.s)
}

export default function Review() {
  useDocumentTitle('复习')
  const { stations } = useOutletContext<ShellData>()
  const { progress } = useProgress()
  const plan = getTodayPlan(8)
  const next = nextStation()
  const weak = weakDimensions()
  const wrongIds = Object.entries(progress.quiz).filter(([, q]) => q.lastCorrect === false).map(([id]) => id)
  const byId = (id: string) => stations.find(s => s.id === id)

  return <article className="study study-wide"><p className="location-label">复习</p><h1>今天刷哪几张</h1>
    <section className="study-section"><SectionHeading title="今天该复习" description="到期卡片优先，其次补薄弱维度，最后开新站。"/>
      {plan.length ? <ul className="plan-list">{plan.map(item => {
        const [sid, q] = item.ref.split(':')
        const s = byId(sid)
        return <li key={item.key}><Link to={s ? '/station/' + s.order : '/review'}>{s?.title ?? sid}{q !== undefined && ' · 第 ' + (Number(q) + 1) + ' 题'}</Link>
          <span>{reasons[item.reason]}{item.due && ' · ' + formatDate(item.due)}</span><small>预计 {item.type === 'quiz' ? 1 : 3} 分钟</small></li>
      })}</ul> : <EmptyState title="今天没有到期卡片，可以开一站新的">
        {next ? <Link to={'/station/' + next.order}>开始 {next.title}</Link> : <Link to="/stage/P1">{stations.length} 站都已掌握，从 P1 再过一遍</Link>}</EmptyState>}
    </section>

    <section className="study-section"><SectionHeading title="错题本" description="自评「忘了」或「勉强」的题会留在这里，重做记得后移出。"/>
      {wrongIds.length ? <LoadContent load={loadQuizBank}>{bank => <ul className="card-list">{wrongIds.map(id => {
        const item = bank.find(b => b.id === id)
        return item ? <WrongItem key={id} item={item} wrongCount={progress.quiz[id].wrongCount}/> : null
      })}</ul>}</LoadContent> : <EmptyState title="错题本是空的" description="做完站点自测后，没记牢的题会出现在这里。"/>}
    </section>

    <section className="study-section"><SectionHeading title="按维度看薄弱" description="分数 = 正确率 × 0.5 + 掌握状态 × 0.3 + 记忆新鲜度 × 0.2，越低越该补。"/>
      <ul className="weak-list">{weak.map(d => {
        const picks = weakestStations(d.stationOrders, stations, progress)
        return <li key={d.key}><div className="weak-head"><Link to={'/dim/' + d.key}>{d.label}</Link><small>{d.stationOrders.length} 站 · {formatPercent(d.score)}</small></div>
          <ProgressBar value={d.score} total={1} label={d.label + '掌握度'}/>
          <p className="study-meta">{picks.length ? <>先补：{picks.map(s => <Link key={s.id} to={'/station/' + s.order}>{s.title}</Link>)}</> : <span>这个维度的站都已掌握。</span>}</p></li>
      })}</ul>
    </section>

    <section className="study-section"><SectionHeading title="学习数据" description="进度只存在这个浏览器里。换电脑前先导出，到新电脑上导入。"/>
      <DataTools/>
    </section>
  </article>
}

function WrongItem({ item, wrongCount }: { item: BankItem; wrongCount: number }) {
  const { recordQuiz } = useProgress()
  const [redo, setRedo] = useState(false)
  return <li className="card">
    <div className="study-meta"><Link to={'/station/' + item.stationOrder}>{item.stationTitle}</Link><span>错过 {wrongCount} 次</span></div>
    {redo ? <QuizCard item={item} onRate={g => { recordQuiz(item.id, isCorrect(g), g); setRedo(false) }}/> : <>
      <Markdown className="quiz-question">{item.q}</Markdown>
      <details><summary>正确答案</summary><div className="quiz-answer"><Markdown>{item.a}</Markdown></div></details>
      <div className="actions"><button className="secondary-action" onClick={() => setRedo(true)}>重做</button></div>
    </>}
  </li>
}

function DataTools() {
  const { importData, exportData } = useProgress()
  const file = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [confirming, setConfirming] = useState(false)
  function download() {
    const blob = exportData()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = blob.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage('已导出 ' + blob.name)
  }
  async function upload(f: File | undefined) {
    if (!f) return
    try { await importData(f); setMessage('已导入 ' + f.name + '，进度已替换为备份内容') }
    catch (e) { setMessage(e instanceof Error ? e.message : '导入失败') }
    finally { if (file.current) file.current.value = '' }
  }
  function clear() {
    localStorage.removeItem(PROGRESS_KEY)
    window.dispatchEvent(new CustomEvent(PROGRESS_CHANGE))
    setConfirming(false)
    setMessage('学习进度已清空')
  }
  return <div className="data-tools">
    <div className="actions">
      <button className="secondary-action" onClick={download}>导出进度</button>
      <button className="secondary-action" onClick={() => file.current?.click()}>导入进度</button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => upload(e.target.files?.[0])}/>
      {!confirming && <button className="text-button danger" onClick={() => setConfirming(true)}>清空进度</button>}
    </div>
    {confirming && <div className="confirm-row" role="alertdialog" aria-label="确认清空">
      <p>清空后站点状态、复习卡片、错题和重点标记都会删除，无法撤销。建议先导出备份。</p>
      <div className="actions"><button className="secondary-action danger" onClick={clear}>确认清空</button>
        <button className="text-button" onClick={() => setConfirming(false)}>取消</button></div>
    </div>}
    <p role="status" className="muted">{message}</p>
  </div>
}
