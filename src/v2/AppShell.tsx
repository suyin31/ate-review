import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { catalog, referenceIndex, useResource, type Catalog, type Entry } from './lib/data'

export const sections = [
  ['tests', '测试项'], ['code', '代码与函数'], ['conflicts', '冲突与原厂定论'],
  ['terms', '术语速查'], ['review', '复习'], ['tutor', 'AI 助教']
] as const
export const useCatalog = () => useOutletContext<Catalog>()

function Search({ modules }: { modules: Entry[] }) {
  const [query, setQuery] = useState('')
  const { value: references } = useResource(referenceIndex)
  const navigate = useNavigate()
  const needle = query.trim().toLowerCase()
  const hits = needle ? [...modules.map(m => ({ title: m.title, keywords: m.question, path: '/modules/' + m.id })), ...(references || [])]
    .filter(h => (h.title + ' ' + h.keywords).toLowerCase().includes(needle)).slice(0, 10) : []
  return <div className="v-search" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setQuery('') }}>
    <input type="search" aria-label="搜索模块、测试项、代码和术语" placeholder="搜索模块、测试项、代码和术语" value={query}
      onChange={e => setQuery(e.target.value)} onKeyDown={e => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') setQuery('')
        if (e.key === 'Enter' && hits[0]) { navigate(hits[0].path); setQuery('') }
      }} />
    {needle && <div className="v-results">{hits.length ? hits.map(h => <Link key={h.path} to={h.path} onClick={() => setQuery('')}>{h.title}</Link>) : '未找到结果'}</div>}
  </div>
}

export default function AppShell() {
  const { value, error } = useResource(catalog)
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return <div className="v2"><header className="v-bar"><div className="v-wrap">
    <div className="v-top"><Link className="wordmark" to="/">ATE 复习台</Link><Search key={pathname} modules={value?.modules || []} /></div>
    <nav aria-label="主导航"><NavLink to="/" end>学习首页</NavLink>{sections.map(([path, label]) => <NavLink key={path} to={'/' + path}>{label}</NavLink>)}</nav>
  </div></header><main className="v-wrap">{value ? <Outlet context={value} /> : <p role="status">{error ? '数据读取失败，请刷新重试。' : '正在读取学习目录…'}</p>}</main></div>
}
