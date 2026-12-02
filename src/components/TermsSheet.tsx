import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import blocks from '../data/blocks.json'
import terms from '../data/terms.json'
import { markLast } from '../lib/study.ts'
import Sheet from './Sheet.tsx'

type Props = { open: boolean, onClose: () => void, initial?: string }
type Term = (typeof terms)[number]

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
const blockOf = new Map<string, string>()
for (const b of blocks) for (const c of b.chapters) blockOf.set(c.id, b.id)

function matches(t: Term, q: string) {
  if (!q) return true
  return [t.term, t.en, t.zh, ...(t.aliases as string[])].some(s => norm(s ?? '').includes(q))
}

export default function TermsSheet({ open, onClose, initial }: Props) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setQ(initial ?? '')
    const hit = initial ? terms.find(t => norm(t.term) === norm(initial)) : undefined
    setExpanded(hit ? hit.term : null)
  }, [open, initial])

  const groups = useMemo(() => {
    const nq = norm(q)
    return blocks.map(b => ({
      block: b,
      items: terms.filter(t => blockOf.get(t.chapter) === b.id && matches(t, nq)),
    })).filter(g => g.items.length)
  }, [q])

  const goChapter = (id: string) => {
    markLast(id)
    navigate('/c/' + id)
    onClose()
  }

  return (
    <Sheet open={open} onClose={onClose} title="名词速查" aside={`${terms.length} 条`}>
      <div className="terms-search">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="搜中文、英文或缩写" aria-label="搜索名词" spellCheck={false} />
      </div>
      {groups.length === 0 && <p className="terms-empty">没有找到，换个词试试</p>}
      {groups.map(g => (
        <section key={g.block.id} className="terms-group">
          <h3 className="terms-group-head">第 {g.block.num} 部分 · {g.block.title.replace(/与.*$/, '')}</h3>
          <ul>
            {g.items.map(t => {
              const on = expanded === t.term
              return (
                <li key={t.term} className={'terms-row' + (on ? ' is-open' : '')}>
                  <button type="button" className="terms-row-head" aria-expanded={on}
                    onClick={() => setExpanded(on ? null : t.term)}>
                    <span className="terms-term">{t.term}</span>
                    <span className="terms-zh">{t.zh}</span>
                  </button>
                  {on && (
                    <div className="terms-def">
                      <p>{t.def}</p>
                      <button type="button" className="terms-link" onClick={() => goChapter(t.chapter)}>出现在 {t.chapter} ›</button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </Sheet>
  )
}
