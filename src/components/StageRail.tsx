import { Link, NavLink, useLocation } from 'react-router-dom'
import type { Stage, StationSummary } from '../types'

const tools = [['test-items','测试项'],['code','代码精读'],['functions','函数速查'],['distill','课堂精讲'],['conflicts','冲突与待确认'],['review','复习'],['settings','设置']]
export default function StageRail({ stages, stations, onNavigate }: { stages: Stage[]; stations: StationSummary[]; onNavigate?: () => void }) {
  const { pathname } = useLocation()
  return <nav className="stage-rail" aria-label="阶段与资料" onClick={e => { if ((e.target as Element).closest('a')) onNavigate?.() }}>
    <div className="rail-stages"><h2>项目阶段</h2>{stages.map(stage => {
      const list = stations.filter(s => s.stage.code === stage.code)
      return <details key={stage.code} open={pathname === '/stage/'+stage.code || list.some(s => pathname === '/station/'+s.order)}>
        <summary><span>{stage.code}</span>{stage.name.split(' · ').pop()}</summary>
        <Link to={'/stage/'+stage.code}>阶段总览</Link>{list.map(s => <NavLink key={s.id} to={'/station/'+s.order}>{s.title}</NavLink>)}
      </details>
    })}</div>
    <div className="rail-tools">{tools.map(([path,label]) => <NavLink key={path} to={'/'+path}>{label}</NavLink>)}</div>
  </nav>
}
