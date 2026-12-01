import { Link, useOutletContext, useParams } from 'react-router-dom'
import type { ShellData } from '../components/AppShell'
import { Missing, StationList } from '../components/StudyContent'
import { useDocumentTitle } from '../components/useDocumentTitle'
import { useProgress } from '../lib/useProgress'

export default function Stage() {
  const { code } = useParams()
  const { cross, stations } = useOutletContext<ShellData>()
  const { progress } = useProgress()
  const index = cross.stages.findIndex(s => s.code === code)
  const stage = cross.stages[index]
  useDocumentTitle(stage?.name ?? '找不到这个阶段')
  if (!stage) return <Missing title="找不到这个阶段"/>
  const list = stations.filter(s => s.stage.code === code)
  const required = new Set(list.flatMap(s => s.prerequisites))
  const pending = cross.stages.filter(p => required.has(p.code) && stations.some(s => s.stage.code === p.code && progress.stations[s.id]?.state !== 'mastered'))
  return <article className="study"><h1>{stage.code} · {stage.name}</h1><p>{stage.goal}</p>
    {!!pending.length && <aside>前置没刷完也能直接学，只是会多查几次。<div className="study-meta">{pending.map(p => <Link key={p.code} to={'/stage/'+p.code}>{p.code} · {p.name}</Link>)}</div></aside>}
    <StationList stations={list} progress={progress}/><nav className="study-nav">
      {index > 0 && <Link to={'/stage/'+cross.stages[index-1].code}>上一阶段 · {cross.stages[index-1].name}</Link>}
      {cross.stages[index+1] && <Link to={'/stage/'+cross.stages[index+1].code}>下一阶段 · {cross.stages[index+1].name}</Link>}
    </nav></article>
}
