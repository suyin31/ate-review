import { Link } from 'react-router-dom'
import blocks from '../data/blocks.json'
import { blockStats } from '../lib/study.ts'
import { usePanels } from './Panels.tsx'
import './topbar.css'

type Props = {
  blockId?: string
  title?: string
  percent?: number
  onTerms?: () => void
  onTutor?: () => void
}

export default function TopBar({ blockId, title, percent, onTerms, onTutor }: Props) {
  const panels = usePanels()
  const block = blocks.find(b => b.id === blockId)
  const pct = Math.max(0, Math.min(100, Math.round(percent ?? (block ? blockStats(block.id).percent : 0))))
  const r = 10, c = 2 * Math.PI * r
  return (
    <header className="topbar">
      <div className="topbar-left">
        <Link to="/" className="topbar-back">‹ 书桌</Link>
        {block && <><span className="topbar-sep" aria-hidden="true" />
          <Link to={'/block/' + block.id} className="topbar-block">{block.title}</Link></>}
      </div>
      <div className="topbar-title">{title}</div>
      <div className="topbar-right">
        <button type="button" className="topbar-pill" data-slot="terms"
          onClick={() => onTerms ? onTerms() : panels.openTerms()}>名词速查</button>
        <button type="button" className="topbar-pill" data-slot="tutor"
          onClick={() => onTutor ? onTutor() : panels.openTutor()}>AI 助教</button>
        <span className="topbar-ring" role="img" aria-label={'本部分已学 ' + pct + '%'}>
          <svg width="24" height="24" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r={r} fill="none" stroke="var(--line)" strokeWidth="2" />
            <circle cx="12" cy="12" r={r} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round"
              strokeDasharray={`${(c * pct) / 100} ${c}`} transform="rotate(-90 12 12)" />
          </svg>
          <span>{pct}</span>
        </span>
      </div>
    </header>
  )
}

export function ReadingProgress({ value }: { value: number }) {
  return (
    <div className="reading-progress" aria-hidden="true">
      <div style={{ width: Math.max(0, Math.min(100, value)) + '%' }} />
    </div>
  )
}
