import { useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import BookStage from '../book/BookStage'
import PageTurn, { turnSeenKey } from '../components/PageTurn'
import { useCatalog } from '../AppShell'
import { description, isDue, lastKey, reviewed, type BlockInfo } from '../lib/data'
const DESK_KEY = 'ate_desk_seen'
/** 跳回首页时带上 { desk: true } 即强制显示书桌 */
export type HomeState = { desk?: boolean }

const css = `
.h-page{max-width:720px;margin:0 auto;padding:48px 0 64px;background:var(--bg)}
.h-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
.h-head h1{margin:0;font-size:40px;font-weight:600;letter-spacing:-.02em;color:var(--ink)}
.h-lead{margin:8px 0 32px;font-size:17px;line-height:1.47;color:var(--ink-2)}
.h-btn{flex:none;height:32px;padding:0 14px;font-size:13px;font-weight:500;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:980px;cursor:pointer}
.h-btn:hover{background:var(--bg-2)}
.h-pair{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:48px}
.h-card{display:flex;flex-direction:column;gap:6px;padding:20px 24px;background:var(--bg-2);border-radius:18px}
.h-card small{font-size:12px;color:var(--ink-3);letter-spacing:.08em}
.h-card h2{margin:0;font-size:19px;font-weight:600;color:var(--ink)}
.h-card p{margin:0;font-size:14px;line-height:1.5;color:var(--ink-2)}
.h-card a,.h-card a:visited{align-self:flex-start;margin-top:10px;font-size:15px;font-weight:500;color:var(--primary);text-decoration:none}
.h-card a:hover{text-decoration:underline}
.h-num{font-variant-numeric:tabular-nums}
.h-list{display:flex;flex-direction:column;gap:12px;margin:0;padding:0;list-style:none}
.h-row,.h-row:visited{display:grid;grid-template-columns:40px 1fr auto;gap:16px;align-items:center;padding:20px 24px;background:var(--surface);border:1px solid var(--line);border-radius:18px;color:var(--ink);text-decoration:none;transition:background .2s cubic-bezier(.25,.1,.25,1)}
.h-row:hover{background:var(--bg-2)}
.h-row:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(0,113,227,.35)}
.h-idx{font-family:"SF Mono",ui-monospace,Menlo,Consolas,monospace;font-size:15px;color:var(--ink-3);font-variant-numeric:tabular-nums}
.h-row h3{margin:0;font-size:19px;font-weight:600;letter-spacing:-.01em}
.h-row p{margin:4px 0 0;font-size:14px;line-height:1.5;color:var(--ink-2)}
.h-meta{display:block;margin-top:6px;font-size:12px;color:var(--ink-3);font-variant-numeric:tabular-nums}
.h-side{display:flex;flex-direction:column;align-items:flex-end;gap:10px;width:72px}
.h-arrow{font-size:20px;line-height:1;color:var(--ink-3)}
.h-bar{width:100%;height:2px;background:var(--bg-2);border-radius:2px;overflow:hidden}
.h-bar i{display:block;height:100%;background:var(--primary)}
.h-foot{margin-top:48px;font-size:12px;line-height:1.45;color:var(--ink-3)}
@media (max-width:760px){
 .h-page{padding:32px 0 48px}
 .h-head h1{font-size:30px}
 .h-pair{grid-template-columns:1fr}
 .h-row{grid-template-columns:28px 1fr auto;gap:12px;padding:16px}
 .h-side{width:48px}
 .h-row p{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
}
@media (prefers-reduced-motion:reduce){.h-row{transition:none}}
`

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
  const due = modules.filter(m => isDue(m.id)).length
  return <div className="h-page"><style>{css}</style>
    {turning && <PageTurn label={turning.title} sub={description(turning)} onDone={onTurnDone} />}
    <div className="h-head"><h1>学习</h1><button type="button" className="h-btn" onClick={() => setMode('desk')}>合上书本</button></div>
    <p className="h-lead">五章，从一颗芯片做完到把它测明白。</p>
    <div className="h-pair">
      {current && <article className="h-card"><small>接着刷</small><h2>{current.title}</h2><p>{current.question}</p><Link to={'/modules/' + current.id}>继续学习 ›</Link></article>}
      <article className="h-card"><small>今日到期</small><h2 className="h-num">{due} 张</h2><p>{due ? '按间隔重复安排，趁热过一遍。' : '今天没有到期的卡片。'}</p><Link to="/review">开始复习 ›</Link></article>
    </div>
    <ol className="h-list">{blocks.map((block, i) => {
      const entries = modules.filter(m => m.blockId === block.id)
      const minutes = entries.reduce((s, m) => s + (m.minutes || 0), 0)
      const pct = entries.length ? Math.round(entries.filter(m => reviewed(m.id)).length / entries.length * 100) : 0
      return <li key={block.id}><Link className="h-row" to={'/learn/' + block.id} onClick={openBlock(block)}>
        <span className="h-idx">{String(block.order ?? i + 1).padStart(2, '0')}</span>
        <div><h3>{block.title}</h3><p>{description(block)}</p><span className="h-meta">{entries.length} 节 · 约 {minutes} 分钟</span></div>
        <div className="h-side"><span className="h-arrow" aria-hidden="true">›</span><span className="h-bar" role="progressbar" aria-label="完成度" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + '%' }} /></span></div>
      </Link></li>
    })}</ol>
    <footer className="h-foot">数据来源：课程资料、机台工程与芯片手册。判据以老师与 datasheet 为准。</footer>
  </div>
}
