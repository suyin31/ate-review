import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { catalog, referenceIndex, useResource, type Catalog, type Entry } from './lib/data'

export const sections = [
  ['tests', '测试项'], ['code', '代码与函数'], ['conflicts', '冲突与原厂定论'],
  ['terms', '术语速查'], ['review', '复习'], ['tutor', 'AI 助教']
] as const
export const useCatalog = () => useOutletContext<Catalog>()

const tabs = [['/', '学习'], ['/tests', '测试项'], ['/code', '代码'], ['/review', '复习'], ['/tutor', '助教']] as const

const css = `
.a-nav{position:sticky;top:0;z-index:20;height:48px;background:rgba(255,255,255,.8);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);border-bottom:1px solid var(--line)}
.a-nav-in{max-width:1120px;height:100%;margin:0 auto;padding:0 24px;display:flex;align-items:center;gap:24px}
.a-mark,.a-mark:visited{font-size:15px;font-weight:600;color:var(--ink);text-decoration:none;white-space:nowrap;letter-spacing:-.01em}
.a-links{flex:1;display:flex;justify-content:center;gap:20px;overflow-x:auto;scrollbar-width:none}
.a-links a,.a-links a:visited{font-size:13px;color:var(--ink-2);text-decoration:none;white-space:nowrap;transition:color .2s cubic-bezier(.25,.1,.25,1)}
.a-links a:hover{color:var(--ink)}
.a-links a.active{color:var(--primary)}
.a-search{position:relative;width:220px}
.a-search input{width:100%;height:32px;padding:0 12px;font-size:13px;background:var(--bg-2);border:1px solid transparent;border-radius:12px;color:var(--ink);outline:none}
.a-search input:focus{background:var(--surface);border-color:var(--line-2);box-shadow:0 0 0 3px rgba(0,113,227,.35)}
.a-results{position:absolute;right:0;top:40px;width:min(360px,calc(100vw - 32px));z-index:30;background:var(--surface);border-radius:12px;box-shadow:var(--shadow-2);padding:6px;max-height:50vh;overflow:auto;font-size:14px;color:var(--ink-2)}
.a-results a,.a-results a:visited{display:block;padding:10px 12px;border-radius:8px;color:var(--ink);text-decoration:none}
.a-results a:hover,.a-results a:focus{background:var(--bg-2);outline:none}
.a-results .a-empty{padding:10px 12px}
.a-main{max-width:1120px;margin:0 auto;padding:0 24px}
.a-tabs{display:none}
@media (max-width:760px){
 .a-links{display:none}
 .a-nav-in{padding:0 16px;justify-content:space-between}
 .a-search{width:auto;flex:1;max-width:240px}
 .a-main{padding:0 16px calc(56px + env(safe-area-inset-bottom) + 24px)}
 .a-tabs{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:20;height:calc(56px + env(safe-area-inset-bottom));padding-bottom:env(safe-area-inset-bottom);background:rgba(255,255,255,.92);border-top:1px solid var(--line)}
 .a-tabs a,.a-tabs a:visited{flex:1;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:500;color:var(--ink-3);text-decoration:none}
 .a-tabs a.active{color:var(--primary)}
}
@media (prefers-reduced-motion:reduce){.a-links a{transition:none}}
`

function Search({ modules }: { modules: Entry[] }) {
  const [query, setQuery] = useState('')
  const { value: references } = useResource(referenceIndex)
  const navigate = useNavigate()
  const needle = query.trim().toLowerCase()
  const hits = needle ? [...modules.map(m => ({ title: m.title, keywords: m.question, path: '/modules/' + m.id })), ...(references || [])]
    .filter(h => (h.title + ' ' + h.keywords).toLowerCase().includes(needle)).slice(0, 10) : []
  return <div className="a-search" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setQuery('') }}>
    <input type="search" aria-label="搜索模块、测试项、代码和术语" placeholder="搜索" value={query}
      onChange={e => setQuery(e.target.value)} onKeyDown={e => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') setQuery('')
        if (e.key === 'Enter' && hits[0]) { navigate(hits[0].path); setQuery('') }
      }} />
    {needle && <div className="a-results">{hits.length ? hits.map(h => <Link key={h.path} to={h.path} onClick={() => setQuery('')}>{h.title}</Link>) : <div className="a-empty">未找到结果</div>}</div>}
  </div>
}

export default function AppShell() {
  const { value, error } = useResource(catalog)
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  if (/^\/(learn|modules)(\/|$)/.test(pathname)) return <div className="v2">
    {value ? <Outlet context={value} /> : <p role="status">{error ? '数据读取失败，请刷新重试。' : '正在读取学习目录…'}</p>}</div>
  return <div className="v2"><style>{css}</style>
    <header className="a-nav"><div className="a-nav-in">
      <Link className="a-mark" to="/">ATE 复习台</Link>
      <nav className="a-links" aria-label="主导航"><NavLink to="/" end>学习</NavLink>{sections.map(([path, label]) => <NavLink key={path} to={'/' + path}>{label}</NavLink>)}</nav>
      <Search key={pathname} modules={value?.modules || []} />
    </div></header>
    <main className="a-main">{value ? <Outlet context={value} /> : <p role="status">{error ? '数据读取失败，请刷新重试。' : '正在读取学习目录…'}</p>}</main>
    <nav className="a-tabs" aria-label="底部导航">{tabs.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}</nav>
  </div>
}
