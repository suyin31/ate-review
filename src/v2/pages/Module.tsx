import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useCatalog } from '../AppShell'
import ChapterNav, { chapterLabel } from '../components/ChapterNav'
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
const plain = (s: string) => s.replace(/[*`_]/g, '')
function Content({ entry }: { entry: Entry }) {
  const { blocks, modules } = useCatalog()
  const { value, error } = useResource(useCallback(() => detail(entry.id), [entry.id]))
  const [done, setDone] = useState(() => reviewed(entry.id))
  const [active, setActive] = useState('')
  useEffect(() => { if (value) localStorage.setItem(lastKey, entry.id) }, [value, entry.id])
  const block = blocks.find(b => b.id === entry.blockId)!
  const index = modules.indexOf(entry)
  const firstTake = value ? value.blocks.findIndex(b => b.type === 'takeaway') : -1
  const sections = value ? value.blocks.map((b, i) => ({ b, i, id: 'sec-' + i })).filter(s => s.i !== firstTake) : []
  useEffect(() => {
    if (!sections.length) return
    const io = new IntersectionObserver(es => {
      const vis = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (vis[0]) setActive(vis[0].target.id)
    }, { rootMargin: '-64px 0px -60% 0px' })
    sections.forEach(s => { const el = document.getElementById(s.id); if (el) io.observe(el) })
    setActive(a => a || sections[0].id)
    return () => io.disconnect()
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const jump = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setActive(id) }
  const prev = modules[index - 1], next = modules[index + 1]
  return <><ChapterNav crumb={chapterLabel(block.order) + ' · ' + block.title + ' · ' + entry.title} />
    <div className="ap-reader">
      <nav className="ap-toc" aria-label="本节目录"><ol>{sections.map(s => <li key={s.id}>
        <a href={'#' + s.id} className={active === s.id ? 'on' : undefined} aria-current={active === s.id ? 'location' : undefined} onClick={jump(s.id)}>{plain(sectionTitle(s.b))}</a></li>)}</ol></nav>
      <article className="ap-body">
        <h1>{entry.title}</h1><p className="ap-q">{entry.question}</p>
        {value ? <>{firstTake >= 0 && <Takeaway text={(value.blocks[firstTake] as { text: string }).text} />}
          {sections.map(s => <section className="ap-sec" id={s.id} key={s.id}><h2><Inline text={sectionTitle(s.b)} /></h2>{renderBrick(s.b)}</section>)}</>
          : <p role="status">{error ? '正文读取失败，请刷新重试。' : '正在读取正文…'}</p>}
        <footer className="ap-foot">
          {prev && <Link className="ap-btn sec" to={'/modules/' + prev.id}>‹ 上一个</Link>}
          {next && <Link className="ap-btn sec" to={'/modules/' + next.id}>下一个 ›</Link>}
          <button className="ap-btn pri" disabled={done || !value} onClick={() => setDone(markReviewed(entry.id))}>{done ? '已标记为已复习' : '标记为已复习'}</button>
          <DeskBack className="ap-textlink" label="合上书本，回到书桌" icon={false} />
        </footer>
      </article>
    </div></>
}
export default function Module() {
  const { moduleId } = useParams()
  const entry = useCatalog().modules.find(m => m.id === moduleId)
  return entry ? <Content key={entry.id} entry={entry} /> : <p>未找到模块。<Link to="/">返回首页</Link></p>
}
