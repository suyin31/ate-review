import { Link, useLocation } from 'react-router-dom'

type Tab = 'queue' | 'quiz'

export default function ReviewTabs({ value, onChange }: { value: Tab; onChange: (tab: Tab) => void }) {
  const mistakes = useLocation().pathname === '/mistakes'
  return (
    <nav className="rv-tabs" aria-label="复习分区">
      <button aria-current={!mistakes && value === 'queue' ? 'page' : undefined} onClick={() => onChange('queue')}>复习队列</button>
      <button aria-current={!mistakes && value === 'quiz' ? 'page' : undefined} onClick={() => onChange('quiz')}>模块小测</button>
      <Link to="/mistakes" aria-current={mistakes ? 'page' : undefined}>错题本</Link>
    </nav>
  )
}
