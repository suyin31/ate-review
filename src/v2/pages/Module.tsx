import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useCatalog } from '../AppShell'
import Breadcrumb from '../components/Breadcrumb'
import DeskBack from '../components/DeskBack'
import DataTable from '../components/DataTable'
import Inline from '../components/Inline'
import LabCard from '../components/LabCard'
import ShortList from '../components/ShortList'
import Takeaway from '../components/Takeaway'
import TextBlock from '../components/TextBlock'
import { detail, lastKey, markReviewed, reviewed, useResource, type Brick, type Entry } from '../lib/data'

function renderBrick(b: Brick) {
  switch (b.type) {
    case 'table': return <DataTable {...b} />
    case 'lab': return <LabCard {...b} />
    case 'list': return <ShortList {...b} />
    case 'takeaway': return <Takeaway text={b.text} />
    case 'text': return <TextBlock text={b.text} />
    case 'badges': return <div className="v-badges">{b.items.map((item, i) => <code key={i} title={item.label}>{item.value}</code>)}</div>
  }
}
function sectionTitle(b: Brick) {
  if (b.type === 'lab') return '动手试试'
  if ('caption' in b && b.caption) return b.caption
  if (b.type === 'list') return b.items[0]?.split(/[：。]/)[0] || '要点'
  return b.type === 'badges' ? '参数与标记' : '原理说明'
}
function Content({ entry }: { entry: Entry }) {
  const { blocks, modules } = useCatalog()
  const { value, error } = useResource(useCallback(() => detail(entry.id), [entry.id]))
  const [done, setDone] = useState(() => reviewed(entry.id))
  useEffect(() => { if (value) localStorage.setItem(lastKey, entry.id) }, [value, entry.id])
  const block = blocks.find(b => b.id === entry.blockId)!
  const index = modules.indexOf(entry)
  return <article className="v-reader"><DeskBack /><Breadcrumb block={block} entry={entry} /><h1>{entry.title}</h1><p>{entry.question}</p>
    {value ? <>{value.blocks.map((b, i) => b.type === 'takeaway' ? <Takeaway key={i} text={b.text} /> :
      b.type === 'lab' ? <LabCard key={i} {...b} /> :
      <details className="v-section" key={i} open={i === 1}><summary><Inline text={sectionTitle(b)} /></summary>{renderBrick(b)}</details>)}
      <div className="actions"><button className="primary-action" disabled={done} onClick={() => { setDone(markReviewed(entry.id)) }}>{done ? '已标记为已复习' : '标记为已复习'}</button>
      <Link to={'/review?scope=' + entry.id}>去复习这一节</Link></div></> : <p role="status">{error ? '正文读取失败，请刷新重试。' : '正在读取正文…'}</p>}
    <nav className="v-siblings" aria-label="相邻模块">{index > 0 && <Link to={'/modules/' + modules[index - 1].id}>上一个 · {modules[index - 1].title}</Link>}
    {modules[index + 1] && <Link to={'/modules/' + modules[index + 1].id}>下一个 · {modules[index + 1].title}</Link>}</nav>
  </article>
}
export default function Module() {
  const { moduleId } = useParams()
  const entry = useCatalog().modules.find(m => m.id === moduleId)
  return entry ? <Content key={entry.id} entry={entry} /> : <p>未找到模块。<Link to="/">返回首页</Link></p>
}
