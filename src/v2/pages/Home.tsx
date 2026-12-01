import { useState, type MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import BookOpening from '../components/BookOpening'
import BlockCard from '../components/BlockCard'
import PageTurn, { turnSeenKey } from '../components/PageTurn'
import { useCatalog } from '../AppShell'
import { description, isDue, lastKey, type BlockInfo } from '../lib/data'
const BOOK_KEY = 'ate_book_opened'
const BookIcon = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
  <path d="M12 6.5C10.5 5.2 8.3 4.5 6 4.5c-1.1 0-2.1.15-3 .45v13.5c.9-.3 1.9-.45 3-.45 2.3 0 4.5.7 6 2 1.5-1.3 3.7-2 6-2 1.1 0 2.1.15 3 .45V4.95c-.9-.3-1.9-.45-3-.45-2.3 0-4.5.7-6 2Z" />
  <path d="M12 6.5V20" />
</svg>
export default function Home() {
  const { blocks, modules } = useCatalog()
  const current = modules.find(m => m.id === localStorage.getItem(lastKey)) || modules[0]
  const [showBook, setShowBook] = useState(() => !sessionStorage.getItem(BOOK_KEY))
  const onBookOpen = () => { sessionStorage.setItem(BOOK_KEY, '1'); setShowBook(false) }
  const navigate = useNavigate()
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
  return <>{showBook && <BookOpening onOpen={onBookOpen} />}
  {turning && <PageTurn label={turning.title} sub={description(turning)} onDone={onTurnDone} />}
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}><h1>学习首页</h1><button type="button" className="secondary-action v-icon-btn" onClick={() => setShowBook(true)} aria-label="重新翻开手册" title="重新翻开手册"><BookIcon /></button></div><div className="v-pair">
    {current && <article className="v-card"><small>接着刷</small><h2>{current.title}</h2><p>{current.question}</p><Link className="primary-action" to={'/modules/' + current.id}>继续学习</Link></article>}
    <article className="v-card"><h2>今日到期 {modules.filter(m => isDue(m.id)).length} 张</h2><Link className="secondary-action" to="/review">开始复习</Link></article>
  </div><h2>学习目录</h2><div className="v-blocks">{blocks.map(block => <BlockCard key={block.id} block={block} entries={modules.filter(m => m.blockId === block.id)} onClick={openBlock(block)} />)}</div>
  <footer>数据来源：课程资料、机台工程与芯片手册。判据以老师与 datasheet 为准。</footer></>
}
