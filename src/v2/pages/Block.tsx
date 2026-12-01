import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useCatalog } from '../AppShell'
import DeskBack from '../components/DeskBack'
import ModuleCard from '../components/ModuleCard'
import PageTurn, { turnSeenKey } from '../components/PageTurn'
import { description, platforms } from '../lib/data'
export default function Block() {
  const { blockId } = useParams()
  const { blocks, modules } = useCatalog()
  const block = blocks.find(b => b.id === blockId)
  const location = useLocation()
  const fromHome = (location.state as { fromHome?: boolean } | null)?.fromHome === true
  const [turnFor, setTurnFor] = useState(() => fromHome && blockId && !sessionStorage.getItem(turnSeenKey(blockId)) ? blockId : null)
  const onTurnDone = () => { if (turnFor) sessionStorage.setItem(turnSeenKey(turnFor), '1'); setTurnFor(null) }
  if (!block) return <p>未找到学习块。<Link to="/">返回首页</Link></p>
  const entries = modules.filter(m => m.blockId === blockId)
  return <>{turnFor === block.id && <PageTurn label={block.title} sub={description(block)} onDone={onTurnDone} />}
    <div className="v-back-row"><DeskBack /><Link to="/">‹ 返回首页</Link></div><h1>{block.title}</h1><p>{description(block)}</p>
    {[null, ...platforms(entries)].map((p, i) => <section key={p || 'chip'}><h2>{p || (platforms(entries).length ? '芯片原理与通用测试' : '学习模块')}</h2>
      <div className="v-modules">{entries.filter(m => p ? m.platform === p : m.layer === 'chip').map((entry, j) =>
        <ModuleCard key={entry.id} entry={entry} number={block.order + (p ? String.fromCharCode(64 + i) : '') + '.' + (j + 1)} />)}</div>
    </section>)}</>
}
