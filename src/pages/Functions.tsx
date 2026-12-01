import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import type { ShellData } from '../components/AppShell'
import { LoadContent } from '../components/StudyContent'
import { useDocumentTitle } from '../components/useDocumentTitle'
import { loadFunctions } from '../lib/data'
import type { FunctionRef } from '../types'

const kindLabels: Record<FunctionRef['kind'], string> = { api: 'API', method: '方法', util: '工具' }
const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#']
const letterOf = (name: string) => /^[a-z]/i.test(name) ? name[0].toUpperCase() : '#'

export default function Functions() {
  useDocumentTitle('函数速查')
  return <article className="study study-wide"><p className="location-label">函数速查</p><h1>函数速查</h1>
    <p className="station-body">从代码精读里抽出来的机台 API 和函数，只收真实出现过的名字。点片段名直接跳到那段代码。</p>
    <LoadContent load={loadFunctions}>{list => <FunctionTable list={list}/>}</LoadContent>
  </article>
}

function FunctionTable({ list }: { list: FunctionRef[] }) {
  const { stations } = useOutletContext<ShellData>()
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
  const shown = q ? sorted.filter(f => [f.name, f.signature ?? '', ...f.snippetTitles].join('\n').toLowerCase().includes(q)) : sorted
  const groups = letters.map(l => ({ letter: l, list: shown.filter(f => letterOf(f.name) === l) })).filter(g => g.list.length)
  const present = new Set(groups.map(g => g.letter))
  const stationTitle = (n: number) => stations.find(s => s.order === n)?.title ?? '第 ' + n + ' 站'
  const jump = (l: string) => document.getElementById('fn-' + l)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return <>
    <div className="search-row"><input type="search" className="text-input" value={query} onChange={e => setQuery(e.target.value)}
      placeholder="搜函数名、签名或片段标题，比如 qtmu、SetOn" aria-label="搜索函数"/>
      <small className="muted">{q ? '找到 ' + shown.length + ' 个' : '共 ' + list.length + ' 个'}</small></div>
    <nav className="letter-bar" aria-label="按首字母跳转">{letters.map(l =>
      <button key={l} type="button" disabled={!present.has(l)} onClick={() => jump(l)} aria-label={l === '#' ? '符号开头' : l + ' 开头'}>{l}</button>)}</nav>
    {groups.length ? groups.map(g => <section key={g.letter} id={'fn-' + g.letter} className="fn-group">
      <h2>{g.letter === '#' ? '符号 / 其他' : g.letter}</h2>
      <div className="table-scroll"><table className="fn-table">
        <thead><tr><th scope="col">名字</th><th scope="col">类型</th><th scope="col">出现</th><th scope="col">所在片段</th><th scope="col">关联站</th></tr></thead>
        <tbody>{g.list.map(f => <tr key={f.name}>
          <td><code className="fn-name">{f.name}</code>{f.signature && f.signature !== f.name && <code className="fn-sig">{f.signature}</code>}</td>
          <td><span className="status-pill">{kindLabels[f.kind]}</span></td>
          <td className="fn-count">{f.occurrences}</td>
          <td><ul>{f.snippetIds.map((id, i) => <li key={id}><Link to={'/code?id=' + id}><span className="card-id">{id}</span>{f.snippetTitles[i] ?? ''}</Link></li>)}</ul></td>
          <td><ul>{f.stationOrders.map(n => <li key={n}><Link to={'/station/' + n}>{stationTitle(n)}</Link></li>)}</ul></td>
        </tr>)}</tbody>
      </table></div>
    </section>) : <p className="empty-state">没有这个函数。换个写法试试，比如只搜后半截 <code>SetOn</code>。</p>}
  </>
}
