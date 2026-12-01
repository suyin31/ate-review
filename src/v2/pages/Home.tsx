import { useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import BookStage from '../book/BookStage'
import BlockCard from '../components/BlockCard'
import '../components/cards.css'
import PageTurn, { turnSeenKey } from '../components/PageTurn'
import { useCatalog } from '../AppShell'
import { description, isDue, lastKey, type BlockInfo } from '../lib/data'
const DESK_KEY = 'ate_desk_seen'
/** 跳回首页时带上 { desk: true } 即强制显示书桌 */
export type HomeState = { desk?: boolean }
export default function Home() {
  const { blocks, modules } = useCatalog()
  const current = modules.find(m => m.id === localStorage.getItem(lastKey)) || modules[0]
  const navigate = useNavigate()
  const location = useLocation()
  // 从块页/模块页「合上 · 回到书桌」进来时显示书桌；否则同一次浏览进过列表就直接显示列表
  const [mode, setMode] = useState<'desk' | 'list'>(() =>
    (location.state as HomeState | null)?.desk || !sessionStorage.getItem(DESK_KEY) ? 'desk' : 'list')
  const showList = () => { sessionStorage.setItem(DESK_KEY, '1'); setMode('list'); window.scrollTo(0, 0) }
  // 有 blockId 时 BookStage 已播完推近动画，直接进块页
  const onEnter = (blockId?: string) => { if (blockId) navigate('/learn/' + blockId); else showList() }
  const [turning, setTurning] = useState<BlockInfo | null>(null)
  const openBlock = (block: BlockInfo) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (sessionStorage.getItem(turnSeenKey(block.id))) return
    e.preventDefault()
    setTurning(block)
  }
  const onTurnDone = () => {
    if (!turning) return
    sessionStorage.setItem(turnSeenKey(turning.id), '1')
    navigate('/learn/' + turning.id, { state: { fromHome: true } })
  }
  if (mode === 'desk') return <div className="v-desk-screen"><BookStage onEnter={onEnter} /></div>
  return <>{turning && <PageTurn label={turning.title} sub={description(turning)} onDone={onTurnDone} />}
  <div className="v-home-head"><h1>学习首页</h1><button type="button" className="secondary-action" onClick={() => setMode('desk')}>📖 回到书桌</button></div><div className="v-pair v-home-pair">
    {current && <article className="v-card v-paper v-paper-lead"><small className="v-paper-label">接着刷</small><h2>{current.title}</h2><p>{current.question}</p><div className="v-paper-actions"><Link className="primary-action" to={'/modules/' + current.id}>继续学习</Link></div></article>}
    <article className="v-card v-paper v-paper-due"><h2>今日到期 {modules.filter(m => isDue(m.id)).length} 张</h2><div className="v-paper-actions"><Link className="secondary-action" to="/review">开始复习</Link></div></article>
  </div><h2>学习目录</h2><div className="v-blocks">{blocks.map(block => <BlockCard key={block.id} block={block} entries={modules.filter(m => m.blockId === block.id)} onClick={openBlock(block)} />)}</div>
  <footer>数据来源：课程资料、机台工程与芯片手册。判据以老师与 datasheet 为准。</footer></>
}
