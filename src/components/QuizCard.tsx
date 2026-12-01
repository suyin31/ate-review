import { useState } from 'react'
import { Rating } from 'ts-fsrs'
import type { Grade } from 'ts-fsrs'
import type { QuizItem } from '../types'
import Markdown from './Markdown'

export const grades: { label: string; grade: Grade }[] = [
  { label: '忘了', grade: Rating.Again }, { label: '勉强', grade: Rating.Hard },
  { label: '记得', grade: Rating.Good }, { label: '很熟', grade: Rating.Easy },
]
export const isCorrect = (grade: Grade) => grade === Rating.Good || grade === Rating.Easy

// 先看题、再看答案、最后自评；自评结果交给调用方写进度。
export default function QuizCard({ item, label, onRate }: { item: QuizItem; label?: string; onRate: (grade: Grade) => void }) {
  const [shown, setShown] = useState(false)
  return <div className="quiz-card">{label && <p className="quiz-label">{label}</p>}
    <Markdown className="quiz-question">{item.q}</Markdown>
    {shown ? <>
      <div className="quiz-answer"><Markdown>{item.a}</Markdown>{item.plain && <p>大白话：{item.plain}</p>}</div>
      <p className="quiz-label">自己评一下，这题记得多牢？</p>
      <div className="actions">{grades.map(g => <button key={g.label} className="secondary-action" onClick={() => { setShown(false); onRate(g.grade) }}>{g.label}</button>)}</div>
    </> : <button className="secondary-action" onClick={() => setShown(true)}>看答案</button>}
  </div>
}
