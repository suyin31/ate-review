import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import type { ShellData } from '../components/AppShell'
import EmptyState from '../components/EmptyState'
import PaperCard from '../components/PaperCard'
import ProgressBar from '../components/ProgressBar'
import SectionHeading from '../components/SectionHeading'
import { useDocumentTitle } from '../components/useDocumentTitle'
import { loadDistillIndex, loadTestItems } from '../lib/data'
import { getTodayPlan, weakDimensions } from '../lib/fsrs'
import { useProgress } from '../lib/useProgress'
import type { DistillSummary, TestItem } from '../types'

const models: Record<string,string> = { P1:'元器件 · 仪器仪表', P2:'T861 · LDO', P3:'8200 · LDO', P4:'8200 · TLV70233', P5:'8200 · GX100 / GX1831', P6:'S100 · 74LS138', P7:'MS8000 · 量产数据' }
const reasons = { due:'已到复习时间', weak:'巩固薄弱维度', new:'开始新站' }

export default function Home() {
  useDocumentTitle('首页')
  const { cross, stations } = useOutletContext<ShellData>()
  const { progress } = useProgress()
  const [resources, setResources] = useState<[DistillSummary[], TestItem[]]>()
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    Promise.all([loadDistillIndex(), loadTestItems()]).then(data => { if (active) setResources(data) })
      .catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [attempt])
  const mastered = stations.filter(s => progress.stations[s.id]?.state === 'mastered').length
  const hasProgress = [progress.stations, progress.quiz, progress.cards, progress.marks].some(records => Object.keys(records).length)
  const plan = hasProgress ? getTodayPlan(4) : []
  const weak = hasProgress ? weakDimensions().slice(0, 2) : []
  const recent = stations.filter(s => progress.stations[s.id]?.lastViewedAt)
    .sort((a,b) => Date.parse(progress.stations[b.id].lastViewedAt!) - Date.parse(progress.stations[a.id].lastViewedAt!))[0]
  return <>
    <section className="hero"><div><p className="location-label">顶策科技 · ATE 集训</p>
      <h1>把 {cross.stages.length} 个真实项目，<wbr/>一站一站刷熟。</h1>
      <p className="hero-description">T861 的 LDO → 8200 的 LDO → TLV70233 → GX100/GX1831 → S100 的 74LS138 → MS8000 与量产数据。</p>
      <div className="actions"><Link className="primary-action" to="/review">开始今天的复习</Link><Link to="/stage/P1">从 P1 基础开始</Link></div>
      <p className="hero-progress">已掌握 {mastered} / {stations.length} 站 · 今日待复习 {plan.length} 项</p>
      {recent && <Link className="recent" to={'/station/'+recent.order}>最近学习 · {recent.title}</Link>}
    </div><figure><div className="hero-image"><img src={import.meta.env.BASE_URL+'assets/hero-ate-wafer.png'} width={1672} height={941} alt="从晶圆、探针到阶跃响应的测量线路" loading="eager"/></div>
      <figcaption>晶圆 → 探针 → 阶跃响应：这条线路就是你要刷的顺序</figcaption></figure></section>
    <section className="home-section"><SectionHeading title="七个项目阶段" description="从基础知识开始，按机台和芯片进入对应阶段。"/>
      {error ? <EmptyState title="阶段资料没加载出来"><button onClick={() => { setError(false); retry(attempt+1) }}>点这里重试</button></EmptyState> :
      !resources ? <p role="status">正在整理阶段资料…</p> : <div className="stage-grid">{cross.stages.map((stage, i) => {
        const members = stations.filter(s => s.stage.code === stage.code)
        const orders = new Set(members.map(s => s.order))
        const [distills, tests] = resources.map(rows => rows.filter(r => r.relatedStationOrders.some(n => orders.has(n))).length)
        const learned = members.filter(s => progress.stations[s.id]?.state === 'mastered').length
        return <PaperCard key={stage.code} className="stage-card"><Link className="stage-card-link" to={'/stage/'+stage.code}>
          <div className="stage-card-head"><span className="stage-number">{stage.code}</span><div className="stage-card-text"><h3>{stage.name.split(' · ').pop()}</h3>
          <p className="stage-card-model">{models[stage.code]}</p>{i === 0 && <p className="stage-card-goal">{stage.goal}</p>}<small className="stage-card-facts">{members.length} 站 · {distills} 篇精讲 · {tests} 个测试项</small></div></div>
          <div className="mastery">{learned}/{members.length} 已掌握<ProgressBar value={learned} total={members.length}/></div>
        </Link></PaperCard>
      })}</div>}
    </section>
    <section className="home-section"><div className="heading-row"><SectionHeading title="今天的复习"/><Link to="/review">查看全部</Link></div>
      {plan.length ? <ul className="plan-list">{plan.map(item => {
        const [id, index] = item.ref.split(':')
        const s = stations.find(st => st.id === id)
        return <li key={item.key}><Link to={s ? '/station/'+s.order : '/review'}>{s?.title ?? item.ref}{index !== undefined && ' · 第 '+(Number(index)+1)+' 题'}</Link><span>{reasons[item.reason]}</span><small>预计 3 分钟</small></li>
      })}</ul> : <EmptyState title={hasProgress ? '今天的复习已完成' : '第一次来，从 P1 基础开始最稳'}><Link className="secondary-action" to="/stage/P1">从 P1 基础开始</Link></EmptyState>}
    </section>
    <section className="home-section"><SectionHeading title="四大视角"/><div className="dimension-links">{cross.dimensions.map(d =>
      <Link key={d.key} to={'/dim/'+d.key}>{d.label} <small>{d.stationOrders.length} 站</small></Link>)}</div>
      {!!weak.length && <p className="weak-links">优先巩固：{weak.map(d => <Link key={d.key} to={'/dim/'+d.key}>{d.label}</Link>)}</p>}
    </section>
  </>
}
