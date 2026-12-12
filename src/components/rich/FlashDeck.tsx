import { useEffect, useState } from 'react'
import { loadQuiz, reviewCard, type QuizCard } from '../../lib/quiz.ts'
import { notifyStudyChange } from '../../lib/useStudy.ts'

/** 章末核心概念闪卡：一次一张，点一下翻面；背面可标记「记住 / 再看看」，记入术语复习队列。 */
export default function FlashDeck({ chapterId }: { chapterId: string }) {
  const [data, setData] = useState<{ id: string; cards: QuizCard[] } | null>(null)
  const [idx, setIdx] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    let cancelled = false
    setIdx(0); setFlipped(false); setDone(false)
    loadQuiz(chapterId).then(q => {
      if (cancelled) return
      const cards = q?.cards ?? []
      setData(cards.length ? { id: chapterId, cards } : null)
    })
    return () => { cancelled = true }
  }, [chapterId])

  const cards = data?.id === chapterId ? data.cards : null
  if (!cards) return null

  const total = cards.length
  const card = cards[Math.min(idx, total - 1)]

  const toggle = () => setFlipped(f => !f)
  const go = (i: number) => { setIdx(i); setFlipped(false) }
  const rate = (known: boolean) => {
    reviewCard(chapterId, card.id, known)
    notifyStudyChange()
    if (idx < total - 1) go(idx + 1)
    else { setFlipped(false); setDone(true) }
  }

  return (
    <section className="study-section deck">
      <header className="study-heading"><h3>核心概念 · 闪卡</h3><span>{total} 张</span></header>
      <div className="flash-count">
        第 {idx + 1}/{total} 张
        <div className="bar"><span style={{ width: `${100 * (idx + 1) / total}%` }} /></div>
      </div>
      {done ? (
        <p className="deck-done" role="status">已完成本轮闪卡</p>
      ) : (
        <>
          <div key={card.id} className={'flash-paper' + (flipped ? ' turned' : '')}>
            <div className="flash-content" role="button" tabIndex={0} aria-pressed={flipped}
              aria-label={flipped ? `${card.def}，翻回正面` : `${card.term}，点一下翻面`}
              onClick={toggle}
              onKeyDown={event => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                if (!event.repeat) toggle()
              }}>
              {flipped ? <span className="flash-definition">{card.def}</span> : (
                <><span className="flash-term">{card.term}</span><small>点一下翻面</small></>
              )}
            </div>
            {flipped && (
              <div className="flash-actions">
                <button type="button" className="btn btn-primary" onClick={() => rate(true)}>记住</button>
                <button type="button" className="btn btn-secondary" onClick={() => rate(false)}>再看看</button>
              </div>
            )}
          </div>
          <div className="deck-nav">
            <button type="button" className="btn-text" disabled={idx === 0} onClick={() => go(idx - 1)}>上一张</button>
            <button type="button" className="btn-text" disabled={idx >= total - 1} onClick={() => go(idx + 1)}>下一张</button>
          </div>
        </>
      )}
    </section>
  )
}
