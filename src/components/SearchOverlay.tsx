import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { chapters } from '../lib/catalog.ts'
import { SearchIcon } from './Panels.tsx'

// 复用首页精选章节，空面板无需加载全文索引。
const suggestions = chapters.filter(c => ['2.1', '2.6', '2.13'].includes(c.id))
const RECENT = 'ate.v5.search.recent'
function readRecent(): string[] {
  try {
    const items = JSON.parse(localStorage.getItem(RECENT) ?? '[]')
    if (Array.isArray(items)) return items.filter(q => typeof q === 'string' && q.trim() && q.length <= 80).slice(0, 5)
  } catch { /* 本机存储不可用 */ }
  return []
}

type SearchModule = typeof import('../lib/search.ts')
let pending: Promise<SearchModule> | undefined
async function loadSearch() {
  pending ??= import('../lib/search.ts')
  try { return await pending }
  catch (err) { pending = undefined; throw err }
}

export default function SearchOverlay({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const navigate = useNavigate()
  const [recent] = useState(readRecent)
  const [engine, setEngine] = useState<SearchModule | null>(null)
  const [failed, setFailed] = useState(false)
  const term = query.trim()
  const needsIndex = !!term && !engine && !failed
  useEffect(() => {
    if (!needsIndex) return
    let cancelled = false
    loadSearch().then(
      mod => { if (!cancelled) setEngine(mod) },
      () => { if (!cancelled) setFailed(true) },
    )
    return () => { cancelled = true }
  }, [needsIndex])
  const results = useMemo(() => term && engine ? engine.search(term, 20) : [], [term, engine])

  useEffect(() => { inputRef.current?.focus() }, [])
  useEffect(() => { setActive(0) }, [query])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const go = (id: string) => {
    if (term && term.length <= 80) {
      const items = [term, ...recent.filter(q => q !== term)].slice(0, 5)
      try { localStorage.setItem(RECENT, JSON.stringify(items)) } catch { /* 仍可跳转 */ }
    }
    onClose()
    navigate(`/c/${id}`)
  }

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
            onChange={e => { setQuery(e.target.value); setFailed(false) }}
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
        {!term ? (
          <div className="spot-empty">
            <p>热门章节</p>
            <div className="spot-suggest">
              {suggestions.map(c => <button key={c.id} onClick={() => go(c.id)}>{c.num} {c.title}</button>)}
            </div>
            {recent.length > 0 && (
              <>
                <p>最近搜索</p>
                <div className="spot-suggest">
                  {recent.map(q => (
                    <button key={q} onClick={() => { setQuery(q); inputRef.current?.focus() }}>{q}</button>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : failed ? (
          <div className="spot-empty" role="alert">
            <p>搜索索引加载失败</p>
            <button className="btn-text" onClick={() => { setFailed(false); inputRef.current?.focus() }}>重试</button>
          </div>
        ) : !engine ? (
          <div className="spot-empty" role="status">正在加载搜索索引…</div>
        ) : results.length === 0 ? (
          <div className="spot-empty" role="status"><p>没有找到「{query}」相关的章节</p></div>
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
