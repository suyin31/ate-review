import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

const pageStyle: CSSProperties = {
  minHeight: '100dvh',
  background: 'var(--bg)',
}

const barStyle: CSSProperties = {
  position: 'sticky',
  top: 0,
  zIndex: 10,
  height: 52,
  display: 'flex',
  alignItems: 'center',
  padding: '0 16px',
  background: 'rgba(255, 255, 255, .72)',
  backdropFilter: 'saturate(180%) blur(20px)',
  WebkitBackdropFilter: 'saturate(180%) blur(20px)',
  borderBottom: '1px solid var(--line)',
}

const backStyle: CSSProperties = {
  color: 'var(--primary)',
  fontSize: 15,
}

const bodyStyle: CSSProperties = {
  padding: '48px 24px',
  textAlign: 'center',
  color: 'var(--ink-3)',
  fontSize: 15,
}

export default function ChapterPlaceholder() {
  return (
    <div style={pageStyle}>
      <header style={barStyle}>
        <Link to="/" style={backStyle}>‹ 书桌</Link>
      </header>
      <main style={bodyStyle}>
        <p>学习台施工中</p>
      </main>
    </div>
  )
}
