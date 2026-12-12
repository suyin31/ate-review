import { readQuizResult, todayKey } from '../../lib/quiz.ts'

export type Grade = 'again' | 'hard' | 'good'
const GRADES: { key: Grade; label: string }[] = [
  { key: 'again', label: '忘了' }, { key: 'hard', label: '模糊' }, { key: 'good', label: '记得' },
]

function fmtDue(d: Date) {
  const days = Math.round((+d - Date.now()) / 86400000)
  const date = `${d.getMonth() + 1} 月 ${d.getDate()} 日`
  if (days <= 0) return `今天 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return `${date}（${days} 天后）`
}

type Props = {
  chapterId: string
  due: { at: Date; grade: Grade } | null
  onRate: (g: Grade) => void
}

/** 章末复习条：三档自评 + 下次复习时间；当天做过自测时在左侧显示成绩。 */
export default function StudyBar({ chapterId, due, onRate }: Props) {
  const quiz = readQuizResult(chapterId)
  const quizToday = quiz && quiz.date === todayKey() ? quiz : null
  return (
    <section className="study-section">
      <header className="study-heading">
        <h3>这一章记住了吗</h3>
        <span>{due ? '已评分：' + GRADES.find(g => g.key === due.grade)?.label : '请自评'}</span>
      </header>
      <div className="review">
      {quizToday && (
        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          今日自测 <span className="num">{quizToday.correct}/{quizToday.total}</span>
        </span>
      )}
      <span className="review-btns">
        {GRADES.map(g => (
          <button type="button" key={g.key} className={'btn-text' + (due?.grade === g.key ? ' is-on' : '')}
            onClick={() => onRate(g.key)}>{g.label}</button>
        ))}
      </span>
      {due && <span className="review-due" role="status">下次复习：<span className="num">{fmtDue(due.at)}</span></span>}
      </div>
    </section>
  )
}
