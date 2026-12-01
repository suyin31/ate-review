import { useEffect, useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import type { ShellData } from '../components/AppShell'
import { LoadContent } from '../components/StudyContent'
import { useDocumentTitle } from '../components/useDocumentTitle'
import { loadConflicts } from '../lib/data'
import type { Conflict, ConflictMeta, ResolutionState } from '../types'

const filters: { label: string; test: (c: Conflict) => boolean }[] = [
  { label: '全部', test: () => true },
  { label: '已核实定论', test: c => c.resolution.state === 'closed' },
  { label: '待现场确认', test: c => c.resolution.state === 'partial' },
  { label: '未覆盖', test: c => c.resolution.state === 'open' },
]
const resolutionLabels: Record<ResolutionState, string> = { closed: '已核实定论', partial: '待现场确认', open: '未覆盖' }
const sideLabels: Record<string, string> = { gemini: 'Gemini', codex: 'Codex' }
const confidenceLabels: Record<string, string> = { low: '把握低', medium: '把握中', high: '把握高' }

export default function Conflicts() {
  useDocumentTitle('冲突与待确认')
  const { cross } = useOutletContext<ShellData>()
  return <article className="study study-wide"><p className="location-label">冲突与待确认</p><h1>{cross.conflictSummary.count} 个待确认问题</h1>
    <LoadContent load={loadConflicts}>{d => <><StatBar meta={d.meta}/><ConflictList list={d.conflicts}/></>}</LoadContent>
  </article>
}

function StatBar({ meta }: { meta: ConflictMeta }) {
  return <div className="stat-bar"><p><span>已核实定论 <span className="stat-num">{meta.verified}</span></span><span>有主结论待现场确认 <span className="stat-num">{meta.partial}</span></span><span>原厂资料未覆盖 <span className="stat-num">{meta.open}</span></span></p>
    <p className="stat-note">{meta.resolutionDate} 已用原厂 Datasheet、8200 手册、原理图与 V50 原始 Excel 逐条核实；标『已核实定论』的按此执行，其余仍需上机或问老师。</p></div>
}

function ConflictList({ list }: { list: Conflict[] }) {
  const { stations } = useOutletContext<ShellData>()
  const [params] = useSearchParams()
  const target = params.get('id')
  const [filter, setFilter] = useState(0)
  useEffect(() => {
    if (!target) return
    setFilter(0)
    requestAnimationFrame(() => document.getElementById('cf-' + target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [target])
  const shown = list.filter(filters[filter].test)
  return <>
    <div className="choices" role="group" aria-label="筛选">{filters.map((f, i) =>
      <button key={f.label} aria-pressed={filter === i} onClick={() => setFilter(i)}>{f.label} <small>{list.filter(f.test).length}</small></button>)}</div>
    {shown.length ? <ol className="card-list">{shown.map(c => {
      const r = c.resolution
      const closed = r.state === 'closed'
      return <li key={c.id} id={'cf-' + c.id} className="card" data-priority={c.priority} data-current={c.id === target || undefined}>
        <div className="study-meta"><span className="card-id">{c.id}</span><span>{c.priority}</span></div>
        <h2 className="card-title">{c.title}</h2>
        <span className="status-pill" data-resolution={r.state}>{resolutionLabels[r.state] ?? r.state}</span>
        <p>{c.question}</p>
        <section><h3>原厂资料怎么说</h3><p>{r.conclusion}</p>
          {!!r.evidence.length && <div className="evidence-list"><span>出处</span><ul>{r.evidence.map(t => <li key={t}>{t}</li>)}</ul></div>}
          {r.stillOpen && <p className="still-open">还差什么：{r.stillOpen}</p>}</section>
        <details><summary>双 AI 当时的判断（历史记录）</summary>
          <div className="position-grid">{c.positions.map(p => <div key={p.side} className="position">
            <h4>{sideLabels[p.side] ?? p.side}{p.stance && <small> · {p.stance}</small>}{p.confidence && <small> · {confidenceLabels[p.confidence] ?? p.confidence}</small>}</h4>
            {p.verdict && <p>{p.verdict}</p>}
            {!!p.points?.length && <ul className="bullet-list">{p.points.map(t => <li key={t}>{t}</li>)}</ul>}
            {!!p.evidence?.length && <><p className="quiz-label">依据</p><ul className="bullet-list">{p.evidence.map(t => <li key={t}>{t}</li>)}</ul></>}
            {!!p.counterEvidence?.length && <><p className="quiz-label">反证与补充</p><ul className="bullet-list">{p.counterEvidence.map(t => <li key={t}>{t}</li>)}</ul></>}
            {p.riskIfWrong && <p className="muted">判错的代价：{p.riskIfWrong}</p>}
          </div>)}</div>
          {!!c.final.basis.length && <><p className="quiz-label">当时的裁决依据</p><ul className="bullet-list">{c.final.basis.map(t => <li key={t}>{t}</li>)}</ul></>}
        </details>
        <section><h3>最后怎么定</h3>
          {closed
            ? <p>{c.final.plain || r.conclusion}</p>
            : <>{c.final.howToConfirm !== r.stillOpen && <p>{c.final.howToConfirm}</p>}{c.final.plain && <p className="muted">大白话：{c.final.plain}</p>}</>}
        </section>
        <div className="study-meta">关联站：{c.stationOrders.length ? c.stationOrders.map(n => {
          const s = stations.find(st => st.order === n)
          return <Link key={n} to={'/station/' + n}>{s ? s.title : '第 ' + n + ' 站'}</Link>
        }) : <span>暂无</span>}</div>
      </li>
    })}</ol> : <p className="muted">这个筛选下没有条目。</p>}
  </>
}
