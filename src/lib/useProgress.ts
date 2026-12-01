import { useCallback, useEffect, useState } from 'react'
import { Rating } from 'ts-fsrs'
import type { Grade } from 'ts-fsrs'
import { rateCard, ratingPatch } from './fsrs'
import { exportProgress, importProgress, loadProgress, PROGRESS_CHANGE, PROGRESS_KEY, saveProgress } from './storage'
import type { StationState } from './storage'

// 浏览类操作（停留满五秒、点状态胶囊）只记 state / lastViewedAt 和一条 view 事件，不碰 FSRS 卡。
// 不传 state 时表示自动浏览：标为「学习中」，但已掌握的站不降级。
function markVisited(id: string, state?: StationState) {
  const at = new Date().toISOString()
  saveProgress(p => {
    const current = p.stations[id]?.state
    const nextState = state ?? (current === 'mastered' ? 'mastered' : 'learning')
    return { stations: { [id]: { state: nextState, updatedAt: at, lastViewedAt: at } },
      events: [...p.events, { type: 'view', at, ref: id }] }
  })
}

// 只在明确评分时调用（自测答完整轮、复习页评分），写 st: 站卡。
function rateStation(id: string, rating: Grade) {
  rateCard('st:' + id, rating)
}

function recordQuiz(id: string, correct: boolean, grade?: Grade) {
  const now = new Date()
  const at = now.toISOString()
  saveProgress(p => {
    const old = p.quiz[id] ?? { attempts: [], wrongCount: 0 }
    const rating = grade ?? (!correct ? Rating.Again : old.wrongCount ? Rating.Hard : Rating.Good)
    const review = ratingPatch(p, 'q:' + id, rating, now)
    return { ...review, quiz: { [id]: { attempts: [...old.attempts, { at, correct }],
      wrongCount: old.wrongCount + Number(!correct), lastCorrect: correct } },
      events: [...review.events, { type: 'quiz', at, ref: id }] }
  })
}

function addMark(ref: string, quote: string, note?: string) {
  const at = new Date().toISOString()
  saveProgress(p => ({ marks: { [ref]: [...(p.marks[ref] ?? []), { at, quote, note }] },
    events: [...p.events, { at, type: 'mark', ref }] }))
}
function removeMark(ref: string, index: number) {
  saveProgress(p => ({ marks: { [ref]: (p.marks[ref] ?? []).filter((_, i) => i !== index) } }))
}

export function useProgress() {
  const [progress, setProgress] = useState(loadProgress)
  const refresh = useCallback(() => setProgress(loadProgress()), [])
  useEffect(() => {
    const external = (event: StorageEvent) => {
      if (event.key === null || event.key === PROGRESS_KEY) refresh()
    }
    window.addEventListener(PROGRESS_CHANGE, refresh)
    window.addEventListener('storage', external)
    refresh()
    return () => {
      window.removeEventListener(PROGRESS_CHANGE, refresh)
      window.removeEventListener('storage', external)
    }
  }, [refresh])
  return { progress, markVisited, rateStation, recordQuiz, addMark, removeMark, rate: rateCard, refresh,
    importData: importProgress, exportData: exportProgress }
}
