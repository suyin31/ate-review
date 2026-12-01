import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useSearchParams } from 'react-router-dom'
import { loadCrossIndex, loadStationsIndex } from '../lib/data'
import type { CrossIndex, StationSummary } from '../types'
import TopBar from './TopBar'
import StageRail from './StageRail'
import EmptyState from './EmptyState'
import AiDrawer from './AiDrawer'
import AiFab from './AiFab'
import { AiContext, contextKey } from './aiContext'
import type { AiControls, AiPageContext } from './aiContext'

export interface ShellData { cross: CrossIndex; stations: StationSummary[] }

const pad = (n: number) => 'S' + String(n).padStart(2, '0')
// 把 "station:15" / "testitem:TI01" / "code:K03" 解析成上下文；找不到对应条目就忽略。
function resolveContext(kind: string, raw: string, data: ShellData): AiPageContext | null {
  if (kind === 'station') {
    const s = data.stations.find(st => st.order === Number(raw.replace(/^S/i, '')))
    return s ? { kind, id: pad(s.order), label: s.title } : null
  }
  if (kind === 'testitem' || kind === 'test') {
    const t = data.cross.testItems.find(x => x.id.toLowerCase() === raw.toLowerCase())
    return t ? { kind: 'testitem', id: t.id, label: t.name } : null
  }
  if (kind === 'code') {
    const c = data.cross.codeIndex.find(x => x.id.toLowerCase() === raw.toLowerCase())
    return c ? { kind, id: c.id, label: c.title } : null
  }
  return null
}
function routeContext(pathname: string, params: URLSearchParams, data?: ShellData): AiPageContext | null {
  if (!data) return null
  const station = pathname.match(/^\/station\/(\d+)/)
  if (station) return resolveContext('station', station[1], data)
  const id = params.get('id')
  if (id && pathname === '/test-items') return resolveContext('testitem', id, data)
  if (id && pathname === '/code') return resolveContext('code', id, data)
  return null
}

export default function AppShell() {
  const [data, setData] = useState<ShellData>()
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  const drawer = useRef<HTMLDialogElement>(null)
  const { pathname } = useLocation()
  const [params, setParams] = useSearchParams()
  const [aiOpen, setAiOpen] = useState(false)
  // 页面主动带入的上下文只在带入它的那一页有效，换页后回落到按路由自动识别。
  const [explicit, setExplicit] = useState<{ page: string; items: AiPageContext[] }>({ page: '', items: [] })
  const [dismissed, setDismissed] = useState<string[]>([])
  const pageParams = new URLSearchParams(params)
  pageParams.delete('ctx')
  const page = pathname + '?' + pageParams.toString()

  useEffect(() => {
    let active = true
    Promise.all([loadCrossIndex(), loadStationsIndex()]).then(([cross, stations]) => {
      if (active) setData({ cross, stations })
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [attempt])
  useEffect(() => {
    const desktop = matchMedia('(min-width: 1024px)')
    const close = () => { if (desktop.matches) drawer.current?.close() }
    desktop.addEventListener('change', close)
    return () => desktop.removeEventListener('change', close)
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setAiOpen(o => !o)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  const ask = useCallback((context: AiPageContext) => {
    setExplicit(prev => ({ page, items: [...(prev.page === page ? prev.items : []).filter(c => c.kind !== context.kind), context] }))
    setDismissed(d => d.filter(k => k !== contextKey(context)))
    setAiOpen(true)
  }, [page])
  const controls = useMemo<AiControls>(() => ({ ask, open: () => setAiOpen(true) }), [ask])

  // 支持 ?ctx=station:15 这类链接直接带上下文打开助教，处理完把参数从地址里去掉。
  const ctx = params.get('ctx')
  useEffect(() => {
    if (!ctx || !data) return
    const [kind, raw = ''] = ctx.split(':')
    const context = resolveContext(kind, raw, data)
    if (context) ask(context)
    setParams(p => { const next = new URLSearchParams(p); next.delete('ctx'); return next }, { replace: true })
  }, [ctx, data, ask, setParams])

  const fromRoute = routeContext(pathname, params, data)
  const pageItems = explicit.page === page ? explicit.items : []
  const contexts = [...pageItems, ...(fromRoute && !pageItems.some(c => c.kind === fromRoute.kind) ? [fromRoute] : [])]
    .filter(c => !dismissed.includes(contextKey(c)))

  const rail = { stages: data?.cross.stages ?? [], stations: data?.stations ?? [] }
  return <AiContext.Provider value={controls}>
    <TopBar stages={data?.cross.stages.length} stations={data?.stations.length} openMenu={() => drawer.current?.showModal()} />
    <div className="shell-grid"><aside className="desktop-rail"><StageRail {...rail}/></aside>
      <div className="page-column"><main>{data ? <Outlet context={data}/> : error ?
        <EmptyState title="数据没加载出来"><button onClick={() => { setError(false); retry(attempt+1) }}>点这里重试</button></EmptyState> : <p role="status">正在翻开项目笔记…</p>}</main>
        <footer>先弄懂为什么测，再记怎么测。<small>资料来自顶策 50 期集训笔记与课堂精讲，判据以老师与 datasheet 为准。</small></footer>
      </div>
    </div>
    <dialog className="nav-drawer" ref={drawer} aria-label="阶段导航" onClick={e => { if (e.target === drawer.current && e.clientX >= drawer.current.getBoundingClientRect().right) drawer.current.close() }}>
      <button className="drawer-close" onClick={() => drawer.current?.close()}>关闭导航</button>
      <StageRail {...rail} onNavigate={() => drawer.current?.close()}/>
    </dialog>
    <AiFab onOpen={() => setAiOpen(true)} hidden={aiOpen}/>
    <AiDrawer open={aiOpen} onClose={() => setAiOpen(false)} contexts={contexts}
      onDismiss={key => setDismissed(d => [...d, key])}/>
  </AiContext.Provider>
}
