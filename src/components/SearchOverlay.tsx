import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import blocks from '../data/blocks.json'
import { search } from '../lib/search.ts'
import type { Result } from '../lib/search.ts'
import { lastChapter, markLast } from '../lib/study.ts'
import './panels.css'

type Props = { open: boolean, onClose: () => void }

const HINTS = ['ldo', '8200', 'kelvin', '开漏', 'cpk']

function chapterMeta(id: string) {
  for (const b of blocks) {
    const c = b.chapters.find(c => c.id === id)
    if (c) return { id: c.id, title: c.title, blockTitle: b.title, question: c.question }
  }
  return null
}

export default function SearchOverlay({ open, onClose }: Props) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const [last, setLast] = useState<ReturnType<typeof chapterMeta>>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQ(''); setActive(0)
    const id = lastChapter()
    setLast(id ? chapterMeta(id) : null)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const raf = requestAnimationFrame(() => inputRef.current?.focus())
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose() } }
    window.addEventListener('keydown', onEsc)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', onEsc); document.body.style.overflow = prev }
  }, [open, onClose])

  // 44 条文档，搜索 <1ms：渲染期同步计算，不防抖
  const { results, error } = useMemo<{ results: Result[], error: string }>(() => {
    const s = q.trim()
    if (!s) return { results: [], error: '' }
    try {
      return { results: search(s, 8), error: '' }
    } catch (err) {
      console.warn('[search] failed:', err)
      return { results: [], error: err instanceof Error ? err.message : String(err) }
    }
  }, [q])

  useEffect(() => { setActive(0) }, [q])

  if (!open) return null

  const go = (id: string) => {
    markLast(id)
    navigate('/c/' + id)
    onClose()
  }

  const list = q.trim() ? results : last ? [last] : []

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' && list.length) { e.preventDefault(); setActive(i => (i + 1) % list.length) }
    else if (e.key === 'ArrowUp' && list.length) { e.preventDefault(); setActive(i => (i - 1 + list.length) % list.length) }
    else if (e.key === 'Enter' && list[active]) { e.preventDefault(); go(list[active].id) }
  }

  return (
    <div className="spot" role="dialog" aria-modal="true" aria-label="搜索" onKeyDown={onKey}>
      <div className="spot-mask" onClick={onClose} />
      <div className="spot-panel">
        <div className="spot-input">
          <svg className="spot-icon" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <circle cx="7.5" cy="7.5" r="5.75" fill="none" stroke="currentColor" strokeWidth="1.8" />
            <path d="M12 12l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)} placeholder="搜索章节、名词、芯片型号"
            spellCheck={false} autoComplete="off" aria-label="搜索" />
          <kbd className="spot-esc" onClick={onClose}>ESC</kbd>
        </div>
        {!q.trim() && (
          <div className="spot-hints">
            试试：{HINTS.map((h, i) => (
              <span key={h}>{i > 0 && ' / '}<button type="button" onClick={() => { setQ(h); inputRef.current?.focus() }}>{h}</button></span>
            ))}
          </div>
        )}
        {!q.trim() && last && <div className="spot-group">最近一章</div>}
        {list.length > 0 && (
          <ul className="spot-list" role="listbox">
            {list.map((r, i) => (
              <li key={r.id} role="option" aria-selected={i === active}
                className={'spot-item' + (i === active ? ' is-active' : '')}
                onMouseMove={() => setActive(i)} onClick={() => go(r.id)}>
                <span className="spot-num">{r.id}</span>
                <span className="spot-main">
                  <span className="spot-title">{r.title}</span>
                  <span className="spot-sub">{r.blockTitle} · {r.question}</span>
                </span>
                <span className="spot-enter" aria-hidden="true">↵</span>
              </li>
            ))}
          </ul>
        )}
        {q.trim() && results.length === 0 && <div className="spot-empty">没有找到，换个词试试{error && <><br /><code>{error}</code></>}</div>}
      </div>
    </div>
  )
}
