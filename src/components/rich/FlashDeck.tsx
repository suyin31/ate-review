import { useEffect, useState, type KeyboardEvent } from 'react'
import { loadQuiz, reviewCard, type QuizCard } from '../../lib/quiz.ts'
import { notifyStudyChange } from '../../lib/useStudy.ts'

/** 章末核心概念闪卡：一次一张，点一下翻面；背面可标记「记住了 / 再想想」，记入术语复习队列。 */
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
      const cards = q?.cards.slice(0, 4) ?? []
      setData(cards.length ? { id: chapterId, cards } : null)
    })
    return () => { cancelled = true }
  }, [chapterId])

  const cards = data?.id === chapterId ? data.cards : null
  if (!cards) return null

  const total = cards.length
  const card = cards[Math.min(idx, total - 1)]

  const toggle = () => setFlipped(f => !f)
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle() }
  }
  const go = (i: number) => { setIdx(i); setFlipped(false) }
  const rate = (known: boolean) => {
    reviewCard(chapterId, card.id, known)
    notifyStudyChange()
    if (idx < total - 1) go(idx + 1)
    else { setFlipped(false); setDone(true) }
  }

  return (
    <section className="deck" aria-label="核心概念闪卡">
      <div className="deck-head">
        <span>核心概念 · 点一下翻面</span>
        <span>第 <span className="num">{idx + 1}</span> / <span className="num">{total}</span> 张</span>
      </div>

      {done ? (
        <p className="deck-done" role="status">
          <span className="num">{total}</span> 张已过完 · 已记入复习队列
        </p>
      ) : (
        <>
          <div className="deck-stage" onClick={toggle} onKeyDown={onKey} role="button" tabIndex={0}
            aria-pressed={flipped} aria-label={flipped ? `${card.term}：${card.def}` : `${card.term}，点一下看定义`}>
            <div key={card.id} className={'deck-card' + (flipped ? ' is-flipped' : '')}>
              <div className="deck-face deck-face-front" aria-hidden={flipped}>
                <span className="deck-term">{card.term}</span>
                <span className="deck-hint">点一下看定义  ·  记住就打勾</span>
              </div>
              <div className="deck-face deck-face-back" aria-hidden={!flipped}>
                <p className="deck-def">{card.def}</p>
              </div>
            </div>
          </div>

          <div className="deck-foot">
            <div className="deck-nav">
              <button type="button" className="btn-text" disabled={idx === 0} onClick={() => go(idx - 1)}>上一张</button>
              <button type="button" className="btn-text" disabled={idx >= total - 1} onClick={() => go(idx + 1)}>下一张</button>
            </div>
            {flipped && (
              <div className="deck-rate">
                <button type="button" className="btn btn-primary deck-btn" onClick={() => rate(true)}>记住了</button>
                <button type="button" className="btn btn-secondary deck-btn" onClick={() => rate(false)}>再想想</button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
