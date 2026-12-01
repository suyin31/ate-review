import { Link } from 'react-router-dom'
export default function TopBar({ stages, stations, openMenu }: { stages?: number; stations?: number; openMenu: () => void }) {
  return <header className="top-bar">
    <button className="menu-button" aria-label="打开阶段导航" aria-haspopup="dialog" onClick={openMenu}><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 5h16M2 10h16M2 15h16"/></svg></button>
    <Link className="wordmark" to="/">ATE 复习台</Link>
    <small>顶策 50 期{stages !== undefined && stations !== undefined && ` · ${stages} 个项目阶段 · ${stations} 站`}</small>
    <Link className="primary-action" to="/review">开始<span className="label-long">今天的</span>复习</Link>
  </header>
}
