import { Link, useSearchParams } from 'react-router-dom'
import TextBlock from '../components/TextBlock'
import { loadTerms, useResource } from '../lib/data'
import { useCatalog } from '../AppShell'

export default function Terms() {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') || ''
  const { modules } = useCatalog()
  const { value, error } = useResource(loadTerms)
  const matches = value?.filter(row => row.term.toLowerCase().includes(query.trim().toLowerCase()))
  return <><h1>术语速查</h1><input type="search" aria-label="筛选术语" placeholder="筛选术语" value={query}
    onChange={e => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} />
    <p role="status">{matches ? '找到 ' + matches.length + ' 个术语' : error ? '术语读取失败，请刷新重试。' : '正在读取术语…'}</p>
    <div className="v-modules">{matches?.map(row => <article className="v-card" key={row.term}>
      <h2><code>{row.term}</code></h2><TextBlock text={row.context} />
      <Link to={'/modules/' + row.moduleId}>{modules.find(m => m.id === row.moduleId)?.title || '查看原文'}</Link>
    </article>)}</div></>
}
