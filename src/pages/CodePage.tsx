import { useRef, useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import type { ShellData } from '../components/AppShell'
import { AskAiButton, excerptOf } from '../components/aiContext'
import Code from '../components/Code'
import { LoadContent } from '../components/StudyContent'
import { useDocumentTitle } from '../components/useDocumentTitle'
import { loadCodeSnippets } from '../lib/data'
import { formatNumber } from '../lib/format'
import type { CodeSnippet } from '../types'

const langNames: Record<string, string> = { cpp: 'C++', prg: '向量 prg', prj: '工程 prj', sd: '引脚定义 sd', tim: '时序 tim' }
const langName = (lang: string) => langNames[lang] ?? (lang || '代码')

export default function CodePage() {
  useDocumentTitle('代码精读')
  return <article className="study study-wide"><p className="location-label">代码精读</p><h1>代码精读</h1>
    <p className="station-body">老师版测试程序按站拆成片段，每段配一句大白话：这段在机台上干了什么、为什么要这么写。</p>
    <LoadContent load={loadCodeSnippets}>{items => <CodeBrowser items={items}/>}</LoadContent>
  </article>
}

function CodeBrowser({ items }: { items: CodeSnippet[] }) {
  const { stations } = useOutletContext<ShellData>()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [wrap, setWrap] = useState(false)
  const detail = useRef<HTMLElement>(null)
  const q = query.trim().toLowerCase()
  const shown = q ? items.filter(s => [s.id, s.title, s.code].join('\n').toLowerCase().includes(q)) : items
  const current = items.find(s => s.id === params.get('id')) ?? shown[0]
  const stationTitle = (n: number) => stations.find(s => s.order === n)?.title ?? '第 ' + n + ' 站'

  // 一段代码常关联多站，按每个关联站都列一遍，从任意一站找都能找到。
  const orders = [...new Set(shown.flatMap(s => s.relatedStationOrders))].sort((a, b) => a - b)
  const groups = orders.map(n => ({ key: String(n), title: 'S' + String(n).padStart(2, '0') + ' · ' + stationTitle(n), list: shown.filter(s => s.relatedStationOrders.includes(n)) }))
  const loose = shown.filter(s => !s.relatedStationOrders.length)
  if (loose.length) groups.push({ key: 'none', title: '未关联站点', list: loose })

  function pick(id: string) {
    setParams({ id })
    if (matchMedia('(max-width: 768px)').matches) requestAnimationFrame(() => detail.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  return <>
    <div className="search-row"><input type="search" className="text-input" value={query} onChange={e => setQuery(e.target.value)}
      placeholder="按标题或代码内容搜，比如 StsGetParam、开短路" aria-label="搜索代码片段"/>
      <small className="muted">{q ? '找到 ' + shown.length + ' 段' : '共 ' + items.length + ' 段'}</small></div>
    <div className="browser-grid">
      <nav className="browser-list" aria-label="代码清单">{groups.length ? groups.map(g => <section key={g.key}>
        <h2>{g.title}</h2>
        <ul>{g.list.map(s => <li key={s.id}><button type="button" aria-current={s.id === current?.id || undefined} onClick={() => pick(s.id)}>
          <span className="card-id">{s.id}</span>{s.title}</button></li>)}</ul>
      </section>) : <p className="muted">没有匹配的代码片段，换个关键词试试。</p>}</nav>

      <section className="browser-detail" ref={detail}>{current ? <>
        <h2 className="card-title"><span className="card-id">{current.id}</span>{current.title}</h2>
        <div className="study-meta"><span>{langName(current.lang)}</span><span>{formatNumber(current.code.split('\n').length)} 行</span>
          <button type="button" className="text-button" aria-pressed={wrap} onClick={() => setWrap(!wrap)}>{wrap ? '不换行' : '长行自动换行'}</button>
          <AskAiButton context={{ kind: 'code', id: current.id, label: current.title, excerpt: excerptOf(current.plain, current.code) }}/>
        </div>
        <div className={wrap ? 'code-wrap' : undefined}><Code code={current.code} language={langName(current.lang)}/></div>
        <div className="code-plain"><h3>大白话</h3><p>{current.plain}</p></div>
        <div className="study-meta">关联站：{current.relatedStationOrders.length ? current.relatedStationOrders.map(n =>
          <Link key={n} to={'/station/' + n}>{stationTitle(n)}</Link>) : <span>暂无</span>}</div>
      </> : <p className="muted">左边选一段代码。</p>}</section>
    </div>
  </>
}
