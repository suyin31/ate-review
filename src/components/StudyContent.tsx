import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import type { StationSummary } from '../types'
import type { Progress } from '../lib/storage'
import { formatNumber } from '../lib/format'
import StatusPill from './StatusPill'
import EmptyState from './EmptyState'

export function LoadContent<T>({ load, children }: { load: () => Promise<T>; children: (data: T) => ReactNode }) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    load().then(value => { if (active) setData(value) }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [load, attempt])
  if (error) return <EmptyState title="数据没加载出来"><button onClick={() => { setError(false); setAttempt(n => n+1) }}>点这里重试</button></EmptyState>
  return data === undefined ? <p role="status">正在翻开笔记…</p> : children(data)
}

export function Missing({ title }: { title: string }) {
  return <EmptyState title={title} description="可以从首页重新选择项目阶段。"><Link to="/">返回首页</Link></EmptyState>
}

export function StationList({ stations, progress }: { stations: StationSummary[]; progress: Progress }) {
  return <ul className="study-list">{stations.map(s => <li key={s.id}>
    <h3><Link to={'/station/'+s.order}>{s.id} · {s.title}</Link></h3><p>{s.headline}</p>
    <div className="study-meta"><StatusPill state={progress.stations[s.id]?.state ?? 'new'}/>
      {s.dimensions.map((d,i) => <Link key={d} to={'/dim/'+d}>{s.dimensionLabels[i]}</Link>)}
      <span>{s.quizCount} 道自测 · {formatNumber(s.charCount)} 字</span>
    </div>
  </li>)}</ul>
}
