import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { CloseIcon } from '../Panels.tsx'
import type { PoolQuestion } from '../../lib/reviewData.ts'
import { mapScore, recordAnswer } from '../../lib/studyStore.ts'
import { notifyStudyChange } from '../../lib/useStudy.ts'

type Props = {
  questions: PoolQuestion[]
  mode: 'practice' | 'timed'
  scopeLabel: string
  onExit: () => void
  exitLabel?: string
  extraActions?: ReactNode
}

const verdict = { easy: '很稳', good: '掌握得不错', hard: '有几处要回看', again: '建议重读本章' }
const clock = (s: number) => [Math.floor(s / 60), s % 60].map(v => String(v).padStart(2, '0')).join(':')
const letters = 'ABCD'

export default function QuizSession(props: Props) {
  const [retry, setRetry] = useState<{ questions: PoolQuestion[]; attempt: number } | null>(null)
  const questions = retry?.questions ?? props.questions
  return <Round {...props} key={retry?.attempt ?? 0}
    questions={questions} mode={retry ? 'practice' : props.mode} onRetry={questions => setRetry({ questions, attempt: (retry?.attempt ?? 0) + 1 })} />
}

function Round({ questions, mode, scopeLabel, onExit, exitLabel = '返回设置', extraActions, onRetry }: Props & {
  onRetry: (questions: PoolQuestion[]) => void
}) {
  const timed = mode === 'timed'
  const total = questions.length
  const [idx, setIdx] = useState(0)
  const [picks, setPicks] = useState<(number | null)[]>(() => Array(total).fill(null))
  const [revealed, setRevealed] = useState<boolean[]>(() => Array(total).fill(false))
  const [secondsLeft, setSecondsLeft] = useState(300)
  const [deadline] = useState(() => Date.now() + 300000)
  const [result, setResult] = useState(false)
  const submitted = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const exitButton = useRef<HTMLButtonElement>(null)
  const escapeAgain = useRef(false)
  const panel = useRef<HTMLElement>(null)
  const q = questions[idx]
  const last = idx === total - 1

  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
    panel.current?.scrollIntoView({ block: 'start' })
  }, [idx, result])

  function choose(i: number) {
    if (revealed[idx] || submitted.current || i >= q.options.length) return
    if (timed && Date.now() >= deadline) return submit()
    setPicks(picks.map((p, j) => j === idx ? i : p))
    if (!timed) {
      setRevealed(revealed.map((r, j) => r || j === idx))
      recordAnswer(q.chapterId, q.id, i, q.answer)
      notifyStudyChange()
    }
  }

  function submit() {
    if (submitted.current) return
    submitted.current = true
    dialog.current?.close()
    if (timed) {
      setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
      questions.forEach((item, i) => {
        const pick = picks[i]
        if (pick !== null) recordAnswer(item.chapterId, item.id, pick, item.answer)
      })
      notifyStudyChange()
    }
    setResult(true)
  }

  const finish = useEffectEvent(submit)
  useEffect(() => {
    if (!timed || result) return
    const tick = () => {
      const remaining = Math.ceil((deadline - Date.now()) / 1000)
      if (remaining <= 0) finish()
      else setSecondsLeft(remaining)
    }
    const timer = window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [timed, deadline, result])

  function next() {
    if (!timed && !revealed[idx]) return
    if (!last) setIdx(idx + 1)
    else if (!timed) submit()
  }
  function exit() {
    if (!timed || result) return onExit()
    exitButton.current?.focus()
    dialog.current?.showModal()
  }
  const keyboard = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return
    if (document.querySelector('dialog[open], [aria-modal="true"]')) return
    if (e.key === 'Escape') {
      if (escapeAgain.current) onExit()
      else exit()
      return
    }
    escapeAgain.current = false
    if (result || !panel.current?.contains(e.target as Node)) return
    if (/^[1-4]$/.test(e.key)) choose(Number(e.key) - 1)
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) next()
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyboard(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  if (result) {
    const wrong = questions.flatMap((item, i) => picks[i] === item.answer ? [] : [{ item, number: i + 1, pick: picks[i] }])
    const score = total - wrong.length
    return <section ref={panel} tabIndex={-1} data-quiz-result role="status" className="card rv-panel rv-round">
      <div className="rv-score-band" style={{ width: `${100 * score / total}%` }} />
      <h2>得分 <span className="num rv-score">{score} / {total}</span></h2>
      <p>{verdict[mapScore(score, total)]}{timed && <> · 用时 <span className="num">{clock(300 - secondsLeft)}</span></>}</p>
      <div className="rv-actions">
        {!!wrong.length && <button className="btn btn-primary" onClick={() => onRetry(wrong.map(w => w.item))}>重刷本次错题</button>}
        <button className="btn btn-secondary" onClick={onExit}>{exitLabel}</button>
        {extraActions}
      </div>
      {wrong.map(({ item, pick, number }) => <article className="rv-miss" key={item.chapterId + '/' + item.id}>
        <p className="rv-meta num">{item.chapterNum} · 第 {number} 题</p>
        <h3>{item.stem}</h3>
        <p>你的选择：{pick === null ? '未作答' : letters[pick] + ' ' + item.options[pick]}</p>
        <p>正确项：{letters[item.answer]} {item.options[item.answer]}</p>
        <details><summary>查看解析</summary><p data-quiz-why>{item.why}</p></details>
      </article>)}
    </section>
  }

  return <section ref={panel} tabIndex={-1} className="rv-round">
    <div data-quiz-session className="rv-progress rv-quiz-head">
      <span className="chip">{timed ? '计时' : '练习'}</span>
      <span aria-live="polite" className="num">第 {idx + 1} 题 / 共 {total} 题</span>
      <span className="rv-range" title={scopeLabel}>{scopeLabel}</span>
      {timed && <>
        <button className="btn btn-secondary rv-submit" onClick={submit}>交卷</button>
        <span role="timer" className={'num rv-clock' + (secondsLeft <= 60 ? ' rv-urgent' : '')}>{clock(secondsLeft)}</span>
      </>}
      <button className="btn-text rv-exit" ref={exitButton} onClick={exit} aria-label="退出本场">
        <CloseIcon />退出
      </button>
      <div className="bar"><span style={{ width: (idx + 1) / total * 100 + '%' }} /></div>
    </div>
    <div className="card rv-panel" key={idx}>
      <h2 data-quiz-stem>{q.stem}</h2>
      {q.options.map((option, i) => {
        const picked = picks[idx] === i
        const answer = revealed[idx] && i === q.answer
        const bad = revealed[idx] && picked && !answer
        const state = answer ? (picked ? ' is-ok is-answer' : ' is-answer') : bad ? ' is-bad' : ''
        return <button key={i} className={'rv-option' + (picked ? ' is-picked' : '') + state}
          aria-pressed={picked} aria-disabled={revealed[idx]} onClick={() => choose(i)}>
          <span className="num">{letters[i]}</span><span>{option}</span>{answer ? '✓' : bad ? '✗' : ''}
        </button>
      })}
      <div aria-live="polite">
        {revealed[idx] && <div className="rv-why" data-quiz-why>
          <span className="micro">解析</span>
          <strong>{picks[idx] === q.answer ? '✓ 答对了' : '✗ 答错了'}</strong>
          <p>{q.why}</p>
        </div>}
      </div>
      <div className="rv-actions">
        {timed && <button className="btn btn-secondary" disabled={!idx} onClick={() => setIdx(idx - 1)}>上一题</button>}
        <button className="btn btn-primary" disabled={timed ? last : !revealed[idx]} onClick={next}>
          {!timed && last ? '查看结果' : '下一题'}
        </button>
      </div>
      <p className="rv-hint">1–4 选择 · Enter 下一题 · Esc 退出</p>
    </div>
    <dialog ref={dialog} role="alertdialog" aria-labelledby="rv-exit-title" className="rv-dialog"
      onCancel={() => { escapeAgain.current = true }}>
      <h3 id="rv-exit-title">退出后本场成绩不保留</h3>
      <div className="rv-actions">
        <button className="btn btn-primary" onClick={() => dialog.current?.close()}>继续答题</button>
        <button className="btn btn-secondary" onClick={onExit}>退出</button>
      </div>
    </dialog>
  </section>
}
