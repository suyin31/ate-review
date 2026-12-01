import { useState } from 'react'
import { Link, useNavigate, useParams, useOutletContext } from 'react-router-dom'
import type { ShellData } from '../components/AppShell'
import { LoadContent, Missing, StationList } from '../components/StudyContent'
import { useDocumentTitle } from '../components/useDocumentTitle'
import { loadDistillIndex, loadTestItems } from '../lib/data'
import { useProgress } from '../lib/useProgress'

const load = () => Promise.all([loadTestItems(), loadDistillIndex()])
export default function Dimension() {
  const { key } = useParams()
  const { cross, stations } = useOutletContext<ShellData>()
  const dim = cross.dimensions.find(d => d.key === key)
  const navigate = useNavigate()
  const [filter, setFilter] = useState(false)
  const { progress } = useProgress()
  useDocumentTitle(dim?.label ?? '找不到这个视角')
  if (!dim) return <Missing title="找不到这个视角"/>
  const list = stations.filter(s => dim.stationOrders.includes(s.order) && (!filter || progress.stations[s.id]?.state !== 'mastered'))
  const codes = cross.codeIndex.filter(c => c.stationOrders.some(n => dim.stationOrders.includes(n)))
  return <article className="study"><div className="choices">{cross.dimensions.map(d => <button key={d.key} aria-pressed={d.key===key} onClick={() => navigate('/dim/'+d.key)}>{d.label}</button>)}</div>
    <h1>{dim.label}</h1><p>{dim.summary}</p><h2>相关站点</h2>
    <label><input type="checkbox" checked={filter} onChange={e => setFilter(e.target.checked)}/> 只看未掌握</label>
    {list.length ? <StationList stations={list} progress={progress}/> : <p>这个视角的站点都已掌握。</p>}
    <LoadContent load={load}>{([tests, distills]) => <>{[
      { title:'相关测试项', links:tests.filter(t => t.dimension===key).map(t => [t.name,'/test-items?id='+t.id]) },
      { title:'关联站点的代码', links:codes.map(c => [c.title,'/code?id='+c.id]) },
      { title:'相关精讲', links:distills.filter(d => dim.distillIds.includes(d.id)).map(d => [d.title,'/distill/'+d.id]) },
    ].map(g => <section key={g.title}><h2>{g.title}</h2>{g.links.length ? <ul>{g.links.map(([label,to]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul> : <p>资料中暂无对应条目。</p>}</section>)}</>}</LoadContent>
  </article>
}
