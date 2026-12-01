import { useCallback, useEffect, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { Rating } from 'ts-fsrs'
import type { Grade } from 'ts-fsrs'
import type { ShellData } from '../components/AppShell'
import { AskAiButton, excerptOf } from '../components/aiContext'
import Markdown from '../components/Markdown'
import QuizCard, { isCorrect } from '../components/QuizCard'
import { LoadContent, Missing } from '../components/StudyContent'
import { useDocumentTitle } from '../components/useDocumentTitle'
import I2CDiagram from '../components/diagrams/I2CDiagram'
import KelvinDiagram from '../components/diagrams/KelvinDiagram'
import LdoDropoutDiagram from '../components/diagrams/LdoDropoutDiagram'
import OpenDrainDiagram from '../components/diagrams/OpenDrainDiagram'
import { loadConflicts, loadDistillIndex, loadStation, loadTestItems } from '../lib/data'
import { rateCard } from '../lib/fsrs'
import { stateLabel } from '../lib/format'
import { loadProgress, saveProgress } from '../lib/storage'
import type { StationState } from '../lib/storage'
import { useProgress } from '../lib/useProgress'
import type { Conflict, DimensionKey, DistillSummary, QuizItem, Station as StationData, TestItem } from '../types'

const diagrams: [number[], ComponentType][] = [
  [[1, 11, 13], KelvinDiagram], [[17, 20], OpenDrainDiagram], [[18, 21], I2CDiagram], [[7, 8, 9], LdoDropoutDiagram],
]
const dimOrder: DimensionKey[] = ['machine', 'chip', 'test', 'caution']
const dimNames: Record<DimensionKey, string> = { machine: '机台讲解', chip: '芯片讲解', test: '测试项讲解', caution: '注意事项' }
const sectionNames: [string, string][] = [['core', '核心结论'], ['concepts', '概念'], ['engineering', '工程实践'], ['pitfalls', '踩坑记录'], ['sources', '资料来源']]
const nextState: Record<StationState, StationState> = { new: 'learning', learning: 'mastered', mastered: 'new' }
const firstSentence = (text: string) => text.match(/^[^。！？]*[。！？]?/)?.[0] ?? text
type Loaded = [StationData, TestItem[], DistillSummary[], Conflict[]]

export default function Station() {
  const order = Number(useParams().order)
  const { stations } = useOutletContext<ShellData>()
  const summary = stations.find(s => s.order === order)
  const load = useCallback(() => Promise.all([loadStation(order), loadTestItems(), loadDistillIndex(),
    loadConflicts().then(c => c.conflicts)]), [order])
  useDocumentTitle(summary?.title ?? '找不到这一站')
  if (!summary) return <Missing title="找不到这一站"/>
  return <LoadContent key={order} load={load}>{data => <StationView data={data}/>}</LoadContent>
}

function StationView({ data: [station, tests, distills, conflicts] }: { data: Loaded }) {
  const { stations, cross } = useOutletContext<ShellData>()
  const { progress, setStationState, addMark } = useProgress()
  const id = station.id
  const state = progress.stations[id]?.state ?? 'new'

  useEffect(() => {
    const timer = setTimeout(() => {
      // 读最新存储：计时期间用户可能已手动改成已掌握，已掌握不降级。
      if (loadProgress().stations[id]?.state !== 'mastered') setStationState(id, 'learning')
    }, 5000)
    return () => clearTimeout(timer)
  }, [id, setStationState])

  const sorted = [...stations].sort((a, b) => a.order - b.order)
  const at = sorted.findIndex(s => s.id === id)
  const prev = sorted[at - 1], next = sorted[at + 1]
  const stageName = station.stage.name.split(' · ').pop()
  const relatedTests = tests.filter(t => station.testItemIds.includes(t.id) || t.relatedStationOrders.includes(station.order))
  const relatedCode = cross.codeIndex.filter(c => station.codeSnippetIds.includes(c.id) || c.stationOrders.includes(station.order))
  const relatedDistills = distills.filter(d => station.relatedDistillIds.includes(d.id))
  const relatedConflicts = conflicts.filter(c => c.stationOrders.includes(station.order))
  const shownDiagrams = diagrams.filter(([orders]) => orders.includes(station.order)).slice(0, 2)
  const toRelated = () => document.getElementById('station-related')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const toggleMark = (ref: string, quote: string) => {
    if (progress.marks[ref]?.length) saveProgress({ marks: { [ref]: [] } })
    else addMark(ref, quote)
  }

  return <article className="study">
    <nav className="breadcrumb" aria-label="位置"><Link to={'/stage/' + station.stage.code}>{station.stage.code} · {stageName}</Link><span aria-hidden="true">/</span><span>第 {station.order} 站</span></nav>
    <h1>{station.title}</h1>
    <div className="study-meta">
      <button className="status-pill" data-state={state} onClick={() => setStationState(id, nextState[state])}
        title={'点按切换为「' + stateLabel(nextState[state]) + '」'}>{stateLabel(state)}</button>
      {station.dimensions.map((d, i) => <Link key={d} to={'/dim/' + d}>{station.dimensionLabels[i]}</Link>)}
      {!!relatedDistills.length && <button className="text-button" onClick={toRelated}>{relatedDistills.length} 篇精讲</button>}
      {!!relatedTests.length && <button className="text-button" onClick={toRelated}>{relatedTests.length} 个测试项</button>}
      {!!relatedCode.length && <button className="text-button" onClick={toRelated}>{relatedCode.length} 段代码</button>}
      <AskAiButton context={{ kind: 'station', id, label: station.title, excerpt: excerptOf(station.plain.headline, station.plain.body, ...station.keyPoints.map(p => p.title + '：' + p.plain)) }}/>
    </div>

    <section className="study-section"><h2>一句话看懂</h2>
      <p className="station-headline">{station.plain.headline}</p>
      <p className="station-body">{station.plain.body}</p>
    </section>
    {station.analogy.text && <section className="study-section"><h2>打个比方</h2><blockquote className="analogy">{station.analogy.text}</blockquote></section>}

    <section className="study-section"><h2>要点</h2>{dimOrder.map(dim => {
      const points = station.keyPoints.map((p, index) => ({ p, index })).filter(({ p }) => p.dim === dim)
      if (!points.length) return null
      return <div key={dim} className="point-group"><h3>{dimNames[dim]}</h3><ul className="point-list">{points.map(({ p, index }) => {
        const ref = id + ':' + index
        const marked = !!progress.marks[ref]?.length
        return <li key={index} data-marked={marked || undefined}>
          <div><h4>{p.title}</h4><p>{p.plain}</p>{p.detail && <details><summary>展开细节</summary><Markdown>{p.detail}</Markdown></details>}</div>
          <button className="text-button" aria-pressed={marked} onClick={() => toggleMark(ref, p.title)}>{marked ? '取消重点' : '标记重点'}</button>
        </li>
      })}</ul></div>
    })}</section>

    {shownDiagrams.map(([orders, Diagram]) => <Diagram key={orders.join()}/>)}

    <section className="study-section"><h2>自测</h2>
      {station.quiz.length ? <QuizRound stationId={id} items={station.quiz}/> : <p>这一站没有配自测题，可以直接去下一站。</p>}
    </section>

    <section className="study-section" id="station-related"><h2>关联资料</h2>
      <div className="related-grid">
        <RelatedGroup title="测试项" empty="这一站没有对应的测试项。">{relatedTests.map(t =>
          <li key={t.id}><Link to={'/test-items?id=' + t.id}>{t.id} · {t.name}</Link><small>{firstSentence(t.why)}</small></li>)}</RelatedGroup>
        <RelatedGroup title="代码" empty="这一站没有收录代码片段。">{relatedCode.map(c =>
          <li key={c.id}><Link to={'/code?id=' + c.id}>{c.id} · {c.title}</Link></li>)}</RelatedGroup>
        <RelatedGroup title="课堂精讲" empty="这一站没有对应的课堂精讲。">{relatedDistills.map(d =>
          <li key={d.id}><Link to={'/distill/' + d.id}>{d.title}</Link><small>{d.date}</small></li>)}</RelatedGroup>
        <RelatedGroup title="待确认" empty="这一站没有待确认的冲突。">{relatedConflicts.map(c =>
          <li key={c.id}><Link to={'/conflicts?id=' + c.id}>{c.priority} · {c.title}</Link></li>)}</RelatedGroup>
      </div>
    </section>

    <section className="study-section"><h2>展开原文</h2><div className="raw-sections">
      {sectionNames.filter(([key]) => station.sections[key]?.length).map(([key, name]) =>
        <details key={key}><summary>{name}</summary><Markdown>{station.sections[key].join('\n\n')}</Markdown></details>)}
      <details><summary>完整原始笔记</summary><Markdown>{station.rawMarkdown}</Markdown></details>
    </div></section>

    <nav className="study-nav">
      {prev ? <Link to={'/station/' + prev.order}>上一站 · {prev.title}</Link> : <span/>}
      {next && <Link to={'/station/' + next.order}>下一站 · {next.title}</Link>}
    </nav>
  </article>
}

function RelatedGroup({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return <div><h3>{title}</h3>{children.length ? <ul className="related-list">{children}</ul> : <p className="muted">{empty}</p>}</div>
}

function QuizRound({ stationId, items }: { stationId: string; items: QuizItem[] }) {
  const { recordQuiz } = useProgress()
  const [results, setResults] = useState<Grade[]>([])
  const index = results.length
  function rate(grade: Grade) {
    // recordQuiz 会按传入的评分写 q:站id:题号 这张 FSRS 卡，不再重复 rateCard，避免同一题被排程两次。
    recordQuiz(stationId + ':' + index, isCorrect(grade), grade)
    const all = [...results, grade]
    setResults(all)
    if (all.length === items.length) {
      const right = all.filter(isCorrect).length
      const stationGrade = right === all.length ? (all.every(g => g === Rating.Easy) ? Rating.Easy : Rating.Good)
        : right * 2 >= all.length ? Rating.Hard : Rating.Again
      rateCard('st:' + stationId, stationGrade)
    }
  }
  if (index >= items.length) {
    const right = results.filter(isCorrect).length
    return <div className="quiz-card"><p className="quiz-score">答对 {right} / {items.length}</p>
      <p>{right === items.length ? '这一站的题都记得，过几天再来复习。' : '没记牢的题已放进复习页的错题本。'}</p>
      <div className="actions"><button className="secondary-action" onClick={() => setResults([])}>再做一轮</button><Link to="/review">去复习页</Link></div>
    </div>
  }
  return <QuizCard key={index} item={items[index]} label={'第 ' + (index + 1) + ' / ' + items.length + ' 题'} onRate={rate}/>
}
