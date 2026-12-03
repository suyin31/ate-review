import { useEffect, useMemo, useRef, useState } from 'react'
import termsJson from '../data/terms.json'
import { CloseIcon, useIsMobile } from './Panels.tsx'

type Term = (typeof termsJson)[number]
const terms: Term[] = termsJson
const norm = (s: string) => s.normalize('NFKC').toLowerCase()

export default function TermsSheet({ onClose }: { onClose: () => void }) {
  const mobile = useIsMobile()
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { if (!mobile) inputRef.current?.focus() }, [mobile])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const list = useMemo(() => {
    const q = norm(query.trim())
    if (!q) return terms
    return terms.filter(t => [t.term, t.en, t.zh, t.def, ...t.aliases].some(s => norm(s).includes(q)))
  }, [query])

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <aside className={`sheet terms-sheet ${mobile ? 'sheet-bottom' : 'sheet-right'}`} role="dialog" aria-modal="true" aria-label="术语速查">
        <div className="sheet-head">
          <h2>术语速查</h2>
          <button className="sheet-close" onClick={onClose} aria-label="关闭"><CloseIcon /></button>
        </div>
        <input
          ref={inputRef}
          className="sheet-search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={`搜索 ${terms.length} 个术语`}
          aria-label="搜索术语"
        />
        <div className="sheet-body">
          {list.length === 0 && <p className="term-empty">没有匹配的术语</p>}
          {list.map(t => (
            <div className="term" key={t.term + t.chapter}>
              <div className="term-head">
                <span className="term-name">{t.term}</span>
                {t.zh && t.zh !== t.term && <span className="term-zh">{t.zh}</span>}
                {t.en && t.en !== t.term && <span className="term-zh">{t.en}</span>}
              </div>
              <p className="term-def">{t.def}</p>
            </div>
          ))}
        </div>
      </aside>
    </div>
  )
}
