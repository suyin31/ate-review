import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { search } from '../lib/search.ts'
import { SearchIcon } from './Panels.tsx'

const SUGGESTIONS = ['LDO', 'Kelvin', 'dc_measure', 'Cpk']

export default function SearchOverlay({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const navigate = useNavigate()
  const results = useMemo(() => search(query, 20), [query])

  useEffect(() => { inputRef.current?.focus() }, [])
  useEffect(() => { setActive(0) }, [query])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const go = (id: string) => { onClose(); navigate(`/c/${id}`) }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose() }
    else if (e.key === 'ArrowDown' && results.length) { e.preventDefault(); setActive(i => (i + 1) % results.length) }
    else if (e.key === 'ArrowUp' && results.length) { e.preventDefault(); setActive(i => (i - 1 + results.length) % results.length) }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); go(results[active].id) }
  }

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="spot" role="dialog" aria-modal="true" aria-label="搜索" onKeyDown={onKeyDown}>
        <div className="spot-input">
          <SearchIcon size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="搜索章节、测试项或函数"
            aria-label="搜索"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls="spot-results"
            aria-activedescendant={results[active] ? `spot-${results[active].id}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <button className="kbd" onClick={onClose} aria-label="关闭搜索">ESC</button>
        </div>
        {query.trim() === '' ? (
          <div className="spot-empty">
            <p>试试这些</p>
            <div className="spot-suggest">
              {SUGGESTIONS.map(s => (
                <button key={s} onClick={() => { setQuery(s); inputRef.current?.focus() }}>{s}</button>
              ))}
            </div>
          </div>
        ) : results.length === 0 ? (
          <div className="spot-empty"><p>没有找到「{query}」相关的章节</p></div>
        ) : (
          <ul className="spot-results" id="spot-results" role="listbox" ref={listRef}>
            {results.map((r, i) => (
              <li
                key={r.id}
                id={`spot-${r.id}`}
                data-index={i}
                role="option"
                aria-selected={i === active}
                className="spot-item"
                onMouseMove={() => setActive(i)}
                onClick={() => go(r.id)}
              >
                <span className="spot-num">{r.id}</span>
                <span className="spot-main">
                  <span className="spot-title" style={{ display: 'block' }}>{r.title}</span>
                  <span className="spot-snip" style={{ display: 'block' }}>{r.snippet}</span>
                </span>
                <span className="spot-block">{r.blockTitle}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
