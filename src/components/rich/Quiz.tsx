import { recordAnswer } from '../../lib/studyStore.ts'
import { useEffect, useState } from 'react'
import { commitQuiz, loadQuiz, mapScore, readQuizResult, todayKey, type QuizData, type QuizRating } from '../../lib/quiz.ts'
import { getCard } from '../../lib/study.ts'
import { notifyStudyChange } from '../../lib/useStudy.ts'

const LETTERS = ['A', 'B', 'C', 'D']
const VERDICT: Record<QuizRating, string> = {
  easy: '很稳', good: '掌握得不错', hard: '有几处要回看', again: '建议重读本章',
}

function fmtDue(d: Date) {
  const days = Math.round((+d - Date.now()) / 86400000)
  return days <= 0 ? '今天' : `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

function Tick() {
  return (
    <svg className="quiz-check" width="14" height="14" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path d="M2.5 6.2 5 8.6l4.5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

type Result = { correct: number; total: number; rating: QuizRating; due: Date | null }

/** 章末随堂自测：默认折叠，一次一题、点选即判；做完后按成绩给章卡评分（当天仅首次）。 */
export default function Quiz({ chapterId }: { chapterId: string }) {
  const [data, setData] = useState<{ id: string; quiz: QuizData } | null>(null)
  const [open, setOpen] = useState(false)
  const [idx, setIdx] = useState(0)
  const [picks, setPicks] = useState<(number | null)[]>([])
  const [result, setResult] = useState<Result | null>(null)

  useEffect(() => {
    let cancelled = false
    setOpen(false); setIdx(0); setPicks([]); setResult(null)
    loadQuiz(chapterId).then(q => {
      if (cancelled) return
      setData(q && q.questions.length ? { id: chapterId, quiz: q } : null)
    })
    return () => { cancelled = true }
  }, [chapterId])

  const quiz = data?.id === chapterId ? data.quiz : null
  if (!quiz) return null

  const qs = quiz.questions
  const total = qs.length
  const q = qs[Math.min(idx, total - 1)]
  const pick = picks[idx] ?? null
  const answered = picks.filter(p => p != null).length
  const prior = readQuizResult(chapterId)
  const today = prior && prior.date === todayKey() ? prior : null

  const choose = (i: number) => {
    if (pick != null) return
    recordAnswer(chapterId, q.id, i, q.answer)
    notifyStudyChange()
    setPicks(p => { const n = [...p]; n[idx] = i; return n })
  }
  const next = () => {
    if (idx < total - 1) { setIdx(idx + 1); return }
    const correct = qs.reduce((s, x, i) => s + (picks[i] === x.answer ? 1 : 0), 0)
    const r = commitQuiz(chapterId, correct, total)
    const due = r.due ?? new Date(getCard(chapterId).due)
    setResult({ correct, total, rating: mapScore(correct, total), due: Number.isFinite(+due) ? due : null })
    notifyStudyChange()
  }
  const redo = () => { setIdx(0); setPicks([]); setResult(null) }

  const bodyId = `quiz-body-${chapterId}`
  return (
    <section className="study-section">
      <header className="study-heading"><h3>随堂自测</h3><span>{total} 题 · 约 1 分钟</span></header>
      <div className={'quiz-card' + (open ? ' is-open' : '')} aria-label="随堂自测">
      <button type="button" className="quiz-toggle" aria-expanded={open} aria-controls={bodyId}
        onClick={() => setOpen(v => !v)}>
        <span>{open ? '收起自测' : result ? '查看结果' : answered ? '继续自测' : '开始自测'}</span>
        <span className="quiz-toggle-act">{open ? '−' : '＋'}</span>
      </button>

      <div className="quiz-collapse" id={bodyId} inert={!open}>
        <div className="quiz-inner">
          {today && (
            <p className="quiz-today">
              今日已练 · <span className="num">{today.correct}/{today.total}</span>，重做不影响今天的评级
            </p>
          )}

          {result ? (
            <div className="quiz-result" role="status">
              <p className="quiz-score">
                <span className="num">{result.total}</span> 题答对 <span className="num">{result.correct}</span> 题
                <span className="quiz-verdict">{VERDICT[result.rating]}</span>
              </p>
              {result.due && <p className="quiz-due">下次复习：<span className="num">{fmtDue(result.due)}</span></p>}
              <button type="button" className="btn-text quiz-redo" onClick={redo}>重做</button>
            </div>
          ) : (
            <div key={q.id}>
              <div className="quiz-head">
                <span>第 <span className="num">{idx + 1}</span> 题 / 共 <span className="num">{total}</span> 题</span>
                <span>已答 <span className="num">{answered}</span> 题</span>
              </div>
              <p className="quiz-stem">{q.stem}</p>
              <div className="quiz-options">
                {q.options.map((opt, i) => {
                  const cls = pick == null ? ''
                    : i === pick ? (i === q.answer ? ' is-ok' : ' is-bad')
                      : i === q.answer ? ' is-answer' : ''
                  return (
                    <button type="button" key={i} className={'quiz-option' + cls}
                      aria-disabled={pick != null} onClick={() => choose(i)}>
                      <span className="quiz-letter">{LETTERS[i] ?? i + 1}</span>
                      <span className="quiz-opt-text">{opt}</span>
                      {pick != null && i === q.answer && <Tick />}
                    </button>
                  )
                })}
              </div>
              <div className={'quiz-explain' + (pick != null ? ' is-open' : '')} aria-live="polite">
                <div className="quiz-explain-inner">
                  {pick != null && (
                    <>
                      <p className={'quiz-verdict-line ' + (pick === q.answer ? 'is-right' : 'is-wrong')}>
                        {pick === q.answer ? '✓ 答对了' : '✗ 答错了'}
                      </p>
                      <p className="quiz-why">{q.why}</p>
                    </>
                  )}
                </div>
              </div>
              <div className="quiz-foot">
                <button type="button" className="btn btn-secondary quiz-next" disabled={pick == null} onClick={next}>
                  {idx < total - 1 ? '下一题' : '查看结果'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>
    </section>
  )
}
